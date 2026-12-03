import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { geminiStatement, geminiGenerate, geminiJson, geminiModels, geminiSpeak, pcmToWav, GeminiError } from "../src/lib/gemini.ts";
import { offlineAdvice } from "../src/lib/advisor.ts";
import { rankFeed } from "../src/lib/matcher.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";

const ok = (content: string) => new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content } }] }), { status: 200 });
// The compatibility endpoint wraps errors in an array.
const err = (status: number, message: string, reason?: string) =>
  new Response(JSON.stringify([{ error: { code: status, message, status: "X", details: reason ? [{ reason }] : [] } }]), { status });
const modelOf = (init: RequestInit) => JSON.parse(String(init.body)).model as string;

beforeEach(() => {
  (globalThis as { __qadamGemini?: unknown }).__qadamGemini = undefined;
  delete process.env.GEMINI_MODEL;
  process.env.GEMINI_API_KEY = "test-key";
});

test("returns null when no key is configured", async () => {
  delete process.env.GEMINI_API_KEY;
  assert.equal(await geminiStatement("Hello"), null);
});

test("sends the key as a Bearer header, never in the URL, and parses text", async () => {
  let seenUrl = "";
  let auth = "";
  const fake = (async (url: string, init: RequestInit) => {
    seenUrl = url;
    auth = (init.headers as Record<string, string>).authorization;
    return ok("Drafted statement.");
  }) as unknown as typeof fetch;
  assert.equal(await geminiStatement("Prompt", fake), "Drafted statement.");
  assert.ok(seenUrl.endsWith("/openai/chat/completions") && !seenUrl.includes("test-key"));
  assert.equal(auth, "Bearer test-key");
});

test("falls back past a retired model and an overloaded one, then remembers the winner", async () => {
  const calls: string[] = [];
  const fake = (async (_u: string, init: RequestInit) => {
    calls.push(modelOf(init));
    if (calls.length === 1) return err(404, "This model is no longer available to new users.");
    if (calls.length === 2) return err(503, "This model is currently experiencing high demand.");
    return ok("fine");
  }) as unknown as typeof fetch;
  const r = await geminiGenerate({ prompt: "x", fetchImpl: fake });
  assert.equal(r.text, "fine");
  assert.equal(calls.length, 3);
  assert.equal(geminiModels()[0], r.model, "last working model is tried first next time");
});

test("an invalid key stops immediately and is not retried for a minute", async () => {
  let n = 0;
  const fake = (async () => { n += 1; return err(400, "API key not valid. Please pass a valid API key.", "API_KEY_INVALID"); }) as unknown as typeof fetch;
  await assert.rejects(geminiGenerate({ prompt: "x", fetchImpl: fake }), (e: GeminiError) => e.status === 400 && e.code === "API_KEY_INVALID");
  assert.equal(n, 1);
  await assert.rejects(geminiGenerate({ prompt: "x", fetchImpl: fake }));
  assert.equal(n, 1, "circuit breaker answered without calling the API");
});

test("multimodal parts and a JSON schema are sent in the compatible format", async () => {
  let body: { messages: { content: { type: string; image_url?: { url: string }; input_audio?: { format: string } }[] }[]; response_format?: { type: string } } = { messages: [] };
  const fake = (async (_u: string, init: RequestInit) => { body = JSON.parse(String(init.body)); return ok('{"name":"Sana"}'); }) as unknown as typeof fetch;
  const { data } = await geminiJson<{ name: string }>({
    parts: [{ text: "read" }, { image: { mimeType: "application/pdf", data: "QUJD" } }, { audio: { format: "wav", data: "UklG" } }],
    schema: { type: "object", properties: { name: { type: "string" } } },
    fetchImpl: fake,
  });
  assert.equal(data.name, "Sana");
  const parts = body.messages[0].content;
  assert.deepEqual(parts.map((p) => p.type), ["text", "image_url", "input_audio"]);
  assert.equal(parts[1].image_url?.url, "data:application/pdf;base64,QUJD");
  assert.equal(body.response_format?.type, "json_schema");
});

test("speech: native TTS PCM is wrapped into a playable WAV", async () => {
  const pcm = Buffer.alloc(4800, 1).toString("base64");
  const fake = (async (url: string, init: RequestInit) => {
    assert.match(url, /:generateContent$/);
    assert.equal((init.headers as Record<string, string>)["x-goog-api-key"], "test-key");
    return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "audio/L16;codec=pcm;rate=24000", data: pcm } }] } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const wav = await geminiSpeak("Salam", { fetchImpl: fake });
  assert.equal(Buffer.from(wav.slice(0, 4)).toString(), "RIFF");
  assert.equal(wav.length, 44 + 4800);
  assert.equal(new DataView(pcmToWav(new Uint8Array(10), 16000).buffer).getUint32(24, true), 16000);
});

test("offline advisor answers from real matches only", () => {
  const today = new Date("2026-11-30T00:00:00Z");
  const feed = rankFeed(DEMO_PROFILE, OPPORTUNITIES, today);
  assert.match(offlineAdvice("what deadlines are closing soon?", DEMO_PROFILE, feed), /Closest deadlines/);
  const named = feed.find((m) => m.eligible)!;
  const about = offlineAdvice(`tell me about ${named.opportunity.title}`, DEMO_PROFILE, feed);
  assert.ok(about.startsWith(named.opportunity.title) && about.includes(named.opportunity.applyUrl));
});

test("a hanging model can't stall a conversation: the next model is started in parallel", async () => {
  const fake = (async (_u: string, init: RequestInit) => {
    const model = JSON.parse(String(init.body)).model as string;
    if (model === "slow-model") {
      // Never answers on its own; only ends when aborted.
      return new Promise<Response>((_res, rej) => init.signal?.addEventListener("abort", () => rej(Object.assign(new Error("aborted"), { name: "AbortError" }))));
    }
    return ok(`answer from ${model}`);
  }) as unknown as typeof fetch;
  process.env.GEMINI_MODEL = "slow-model";
  const t0 = Date.now();
  const r = await geminiGenerate({ prompt: "x", fetchImpl: fake, hedgeMs: 200, timeoutMs: 5000, tier: "fast" });
  assert.ok(Date.now() - t0 < 1500, `answered in ${Date.now() - t0}ms`);
  assert.notEqual(r.model, "slow-model");
  assert.match(r.text ?? "", /^answer from /);
  delete process.env.GEMINI_MODEL;
});

test("a project-wide rate limit tries one other model, then backs off instead of cascading", async () => {
  let n = 0;
  const fake = (async () => { n += 1; return err(429, "Resource has been exhausted (e.g. check quota).", "RATE_LIMIT_EXCEEDED"); }) as unknown as typeof fetch;
  await assert.rejects(geminiGenerate({ prompt: "x", fetchImpl: fake }), (e: GeminiError) => e.status === 429);
  assert.equal(n, 2, "two models, not all four");
  await assert.rejects(geminiGenerate({ prompt: "x", fetchImpl: fake }), (e: GeminiError) => e.code === "RATE_LIMITED");
  assert.equal(n, 2, "backing off: no call made");
});

test("quality calls are not hedged: a slow model is waited for, not doubled", async () => {
  const calls: string[] = [];
  const fake = (async (_u: string, init: RequestInit) => {
    calls.push(modelOf(init));
    await new Promise((r) => setTimeout(r, 300));
    return ok("slow but fine");
  }) as unknown as typeof fetch;
  const r = await geminiGenerate({ prompt: "x", fetchImpl: fake, tier: "quality", timeoutMs: 5000 });
  assert.equal(r.text, "slow but fine");
  assert.equal(calls.length, 1);
});
