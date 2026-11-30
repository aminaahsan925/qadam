import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { geminiStatement, geminiGenerate, geminiModels, GeminiError } from "../src/lib/gemini.ts";
import { offlineAdvice } from "../src/lib/advisor.ts";
import { rankFeed } from "../src/lib/matcher.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";

const ok = (text: string) =>
  new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text }] } }] }), { status: 200, headers: { "content-type": "application/json" } });
const err = (status: number, message: string, reason?: string) =>
  new Response(JSON.stringify({ error: { code: status, message, status: "X", details: reason ? [{ reason }] : [] } }), { status });

beforeEach(() => {
  (globalThis as { __qadamGemini?: unknown }).__qadamGemini = undefined;
  delete process.env.GEMINI_MODEL;
  process.env.GEMINI_API_KEY = "test-key";
});

test("returns null when no key is configured", async () => {
  delete process.env.GEMINI_API_KEY;
  assert.equal(await geminiStatement("Hello"), null);
});

test("sends the key in a header, never in the URL, and parses text", async () => {
  let seenUrl = "";
  let seenKey = "";
  const fake = (async (url: string, init: RequestInit) => {
    seenUrl = url;
    seenKey = (init.headers as Record<string, string>)["x-goog-api-key"];
    return ok("Drafted statement.");
  }) as unknown as typeof fetch;
  assert.equal(await geminiStatement("Prompt", fake), "Drafted statement.");
  assert.ok(!seenUrl.includes("test-key"));
  assert.equal(seenKey, "test-key");
});

test("falls back past a missing model and a rate-limited one, then remembers the winner", async () => {
  const calls: string[] = [];
  const fake = (async (url: string) => {
    const model = url.split("/models/")[1].split(":")[0];
    calls.push(model);
    if (calls.length === 1) return err(404, "not found");
    if (calls.length === 2) return err(429, "quota");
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
  assert.equal(n, 1, "no pointless fallback across models for a bad key");
  await assert.rejects(geminiGenerate({ prompt: "x", fetchImpl: fake }));
  assert.equal(n, 1, "circuit breaker answered without calling the API");
});

test("2.5 models get a zero thinking budget so drafts are not truncated", async () => {
  process.env.GEMINI_MODEL = "gemini-2.5-flash";
  let body: { generationConfig?: { thinkingConfig?: { thinkingBudget: number } } } = {};
  const fake = (async (_u: string, init: RequestInit) => { body = JSON.parse(String(init.body)); return ok("x"); }) as unknown as typeof fetch;
  await geminiGenerate({ prompt: "x", fetchImpl: fake });
  assert.equal(body.generationConfig?.thinkingConfig?.thinkingBudget, 0);
});

test("offline advisor answers from real matches only", () => {
  const today = new Date("2026-11-30T00:00:00Z");
  const feed = rankFeed(DEMO_PROFILE, OPPORTUNITIES, today);
  const soon = offlineAdvice("what deadlines are closing soon?", DEMO_PROFILE, feed);
  assert.match(soon, /Closest deadlines/);
  const named = feed.find((m) => m.eligible)!;
  const about = offlineAdvice(`tell me about ${named.opportunity.title}`, DEMO_PROFILE, feed);
  assert.ok(about.startsWith(named.opportunity.title));
  assert.ok(about.includes(named.opportunity.applyUrl));
});
