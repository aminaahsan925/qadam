/**
 * One Gemini client for every agent (Scribe, Advisor chat, Rehearser, onboarding,
 * post reader, preparation planner).
 *
 *  - Uses Gemini's OpenAI-compatible endpoint with the API key as a Bearer token
 *    (verified live: text, JSON schema, images, PDFs, audio input, streaming).
 *  - Tries the pinned model, the last model that worked, then current Flash models.
 *    Moves on when a model is retired (404), overloaded (5xx) or times out; stops at
 *    once on key problems and remembers that for a minute.
 *  - A rate limit (429) usually means the project's quota, which every model shares:
 *    one other model is tried, then the client backs off for the time Google asks
 *    (20 s if it doesn't say) instead of spending the next requests on more 429s.
 *  - Only the fast tier starts a second model in parallel when the first is slow.
 *    Quality calls are long by nature, and hedging them would double their cost.
 *  - Speech output uses the native endpoint (the compatibility layer can't return
 *    audio); callers fall back to the browser's voice if it fails.
 */

import { kvGet, kvSet, storageBackend } from "./kv.ts";

const DEFAULT_BASE = "https://generativelanguage.googleapis.com/v1beta";
const QUALITY_MODELS = ["gemini-3-flash-preview", "gemini-flash-latest", "gemini-3.1-flash-lite", "gemini-flash-lite-latest", "gemini-3.5-flash", "gemini-3.5-flash-lite"];
const FAST_MODELS = ["gemini-3.1-flash-lite", "gemini-flash-lite-latest", "gemini-3-flash-preview", "gemini-flash-latest", "gemini-3.5-flash-lite", "gemini-3.5-flash"];
const TTS_MODELS = ["gemini-3.1-flash-tts-preview"];

const base = () => (process.env.GEMINI_BASE_URL?.trim() || DEFAULT_BASE).replace(/\/$/, "");

export function geminiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const key = raw?.trim().replace(/^["']|["']$/g, "");
  return key ? key : null;
}

type Tier = "quality" | "fast";
type Shared = { lastGood?: Partial<Record<Tier, string>>; badUntil?: Record<string, number> };
type State = Shared & { authFailUntil?: number; authError?: GeminiError; syncedAt?: number; rateLimitedUntil?: number };
const g = globalThis as typeof globalThis & { __qadamGemini?: State };
const state = (): State => (g.__qadamGemini ??= {});

const SHARED_KEY = "gemini:models";
const BAD_FOR_MS = 10 * 60_000;

/**
 * Which models work is shared across serverless instances (when durable storage
 * is configured), so a fresh instance doesn't re-discover a slow or failing model.
 */
async function syncShared(): Promise<void> {
  const st = state();
  if (storageBackend() !== "upstash" || (st.syncedAt && Date.now() - st.syncedAt < 60_000)) return;
  st.syncedAt = Date.now();
  const shared = await kvGet<Shared>(SHARED_KEY).catch(() => null);
  if (shared) {
    st.lastGood = { ...shared.lastGood, ...st.lastGood };
    st.badUntil = { ...shared.badUntil, ...st.badUntil };
  }
}
function persist() {
  if (storageBackend() !== "upstash") return;
  const { lastGood, badUntil } = state();
  void kvSet(SHARED_KEY, { lastGood, badUntil }, 86_400).catch(() => {});
}
function markGood(model: string, tier: Tier) {
  const st = state();
  const changed = st.lastGood?.[tier] !== model || st.badUntil?.[model];
  st.lastGood = { ...st.lastGood, [tier]: model };
  if (st.badUntil?.[model]) delete st.badUntil[model];
  if (changed) persist();
}
function markBad(model: string) {
  const st = state();
  st.badUntil = { ...st.badUntil, [model]: Date.now() + BAD_FOR_MS };
  for (const t of ["fast", "quality"] as Tier[]) if (st.lastGood?.[t] === model) delete st.lastGood[t];
  persist();
}

export function geminiModels(tier: Tier = "quality"): string[] {
  // Retired 1.x/2.x models fail for new keys ("no longer available"); ignore an old pin.
  const pinned = process.env.GEMINI_MODEL?.trim().replace(/^gemini-[12](\.\d+)?-.*$/, "") || undefined;
  const st = state();
  const list = tier === "fast" ? FAST_MODELS : QUALITY_MODELS;
  const all = [...new Set([pinned, st.lastGood?.[tier], ...list].filter((m): m is string => Boolean(m)))];
  const now = Date.now();
  const healthy = all.filter((m) => !(st.badUntil?.[m] && st.badUntil[m] > now));
  // Recently failing models go last rather than disappearing, in case everything is struggling.
  return [...healthy, ...all.filter((m) => !healthy.includes(m))];
}

export class GeminiError extends Error {
  status: number;
  tried: string[];
  code?: string;
  constructor(status: number, message: string, tried: string[], code?: string) {
    super(message);
    this.status = status;
    this.tried = tried;
    this.code = code;
  }
}

/** Multimodal input. Images and PDFs travel as data URLs; audio must be WAV or MP3. */
export type Part =
  | { text: string }
  | { image: { mimeType: string; data: string } }
  | { audio: { format: "wav" | "mp3"; data: string } };

export interface Message {
  role: "user" | "assistant";
  content: string | Part[];
}

export interface GenerateInput {
  system?: string;
  prompt?: string;
  parts?: Part[];
  messages?: Message[];
  temperature?: number;
  maxOutputTokens?: number;
  /** JSON Schema for structured output. */
  schema?: Record<string, unknown>;
  json?: boolean;
  tier?: "quality" | "fast";
  timeoutMs?: number;
  /** Start the next model in parallel if the current one hasn't answered by then. */
  hedgeMs?: number;
  fetchImpl?: typeof fetch;
  /** Raw chat-completions messages (assistant tool calls, tool results), sent after `messages`. */
  rawMessages?: unknown[];
  /** Function declarations (chat-completions `tools`). */
  tools?: unknown[];
  /** Try exactly these models, in this order (e.g. keep one model for a whole tool loop). */
  models?: string[];
}

function toContent(content: string | Part[]): unknown {
  if (typeof content === "string") return content;
  return content.map((p) =>
    "text" in p
      ? { type: "text", text: p.text }
      : "image" in p
        ? { type: "image_url", image_url: { url: `data:${p.image.mimeType};base64,${p.image.data}` } }
        : { type: "input_audio", input_audio: { data: p.audio.data, format: p.audio.format } },
  );
}

function buildBody(model: string, input: GenerateInput, stream: boolean) {
  const messages: unknown[] = [];
  if (input.system) messages.push({ role: "system", content: input.system });
  for (const m of input.messages ?? []) messages.push({ role: m.role, content: toContent(m.content) });
  for (const m of input.rawMessages ?? []) messages.push(m);
  if (input.parts?.length) messages.push({ role: "user", content: toContent(input.parts) });
  else if (input.prompt !== undefined) messages.push({ role: "user", content: input.prompt });
  const body: Record<string, unknown> = { model, messages, temperature: input.temperature ?? 0.4 };
  // Gemini 3 counts thinking against the output budget, so keep it generous.
  body.max_tokens = Math.max(2048, (input.maxOutputTokens ?? 1024) * 3);
  if (input.schema) body.response_format = { type: "json_schema", json_schema: { name: "output", schema: input.schema } };
  else if (input.json) body.response_format = { type: "json_object" };
  if (input.tools?.length) {
    body.tools = input.tools;
    body.tool_choice = "auto";
  }
  if (stream) body.stream = true;
  return JSON.stringify(body);
}

function parseError(status: number, text: string, tried: string[]): GeminiError {
  try {
    let j = JSON.parse(text) as unknown;
    if (Array.isArray(j)) j = j[0];
    const e = (j as { error?: { message?: string; status?: string; code?: number; details?: { reason?: string }[] } }).error;
    const reason = e?.details?.find((d) => d.reason)?.reason;
    return new GeminiError(status, e?.message ?? text.slice(0, 300), tried, reason ?? e?.status);
  } catch {
    return new GeminiError(status, text.slice(0, 300) || `HTTP ${status}`, tried);
  }
}

const isKeyProblem = (e: GeminiError) =>
  e.status === 401 || e.status === 403 || (e.status === 400 && /API_KEY|api key/i.test(`${e.code} ${e.message}`));

async function request(input: GenerateInput, stream: boolean): Promise<{ res: Response; model: string }> {
  const key = geminiKey();
  if (!key) throw new GeminiError(0, "GEMINI_API_KEY is not set on the server.", [], "NO_KEY");
  const st = state();
  if (st.authFailUntil && st.authFailUntil > Date.now() && st.authError) throw st.authError;
  if (st.rateLimitedUntil && st.rateLimitedUntil > Date.now()) {
    throw new GeminiError(429, "Gemini is busy right now. Try again in a minute.", [], "RATE_LIMITED");
  }
  await syncShared();

  const tier: Tier = input.tier ?? "quality";
  const fetchImpl = input.fetchImpl ?? fetch;
  const models = input.models?.length ? input.models : geminiModels(tier);
  const timeoutMs = input.timeoutMs ?? 25_000;
  const hedgeMs = input.hedgeMs ?? (tier === "fast" ? 3_500 : Infinity);
  const tried: string[] = [];
  let rateLimited = 0;

  // Staggered race: one model at a time, but if it is slow the next one starts in
  // parallel; the first good answer wins and the others are cancelled.
  return new Promise((resolve, reject) => {
    let next = 0;
    let running = 0;
    let settled = false;
    let last: GeminiError | null = null;
    const controllers: AbortController[] = [];

    const finishWithError = (e: GeminiError) => {
      if (settled) return;
      settled = true;
      controllers.forEach((c) => c.abort());
      reject(e);
    };

    const launch = () => {
      if (settled) return;
      if (next >= models.length) {
        if (running === 0) finishWithError(last ?? new GeminiError(0, "No Gemini model responded.", tried));
        return;
      }
      const model = models[next++];
      tried.push(model);
      running += 1;
      const ctrl = new AbortController();
      controllers.push(ctrl);
      const timer = setTimeout(() => ctrl.abort(), timeoutMs);
      const hedge = Number.isFinite(hedgeMs) ? setTimeout(launch, hedgeMs) : undefined;
      const failed = (e: GeminiError) => {
        clearTimeout(timer);
        clearTimeout(hedge);
        running -= 1;
        if (settled) return;
        last = e;
        markBad(model);
        launch();
      };

      fetchImpl(`${base()}/openai/chat/completions`, {
        method: "POST",
        headers: { "content-type": "application/json", authorization: `Bearer ${key}` },
        body: buildBody(model, input, stream),
        signal: ctrl.signal,
      }).then(
        async (res) => {
          clearTimeout(timer);
          if (settled) {
            res.body?.cancel().catch(() => {});
            return;
          }
          if (res.ok) {
            clearTimeout(hedge);
            settled = true;
            controllers.forEach((c) => c !== ctrl && c.abort());
            st.authFailUntil = undefined;
            markGood(model, tier);
            resolve({ res, model });
            return;
          }
          const err = parseError(res.status, await res.text(), [...tried]);
          if (isKeyProblem(err)) {
            clearTimeout(hedge);
            st.authFailUntil = Date.now() + 60_000;
            st.authError = err;
            return finishWithError(err);
          }
          if (err.status === 400) {
            clearTimeout(hedge);
            return finishWithError(err);
          }
          if (err.status === 429 && ++rateLimited >= 2) {
            clearTimeout(hedge);
            const wait = Number(res.headers.get("retry-after"));
            st.rateLimitedUntil = Date.now() + (Number.isFinite(wait) && wait > 0 ? Math.min(wait, 120) : 20) * 1000;
            return finishWithError(err);
          }
          failed(err);
        },
        (e) => failed(new GeminiError(0, (e as Error).name === "AbortError" ? "Gemini timed out" : (e as Error).message, [...tried], "NETWORK")),
      );
    };
    launch();
  });
}

type Choice = { message?: { content?: string | null }; delta?: { content?: string | null }; finish_reason?: string };

/** One-shot generation. Returns null text when nothing usable came back (e.g. a safety block). */
export async function geminiGenerate(input: GenerateInput): Promise<{ text: string | null; model: string }> {
  const { res, model } = await request(input, false);
  let data = (await res.json()) as unknown;
  if (Array.isArray(data)) data = data[0];
  const text = ((data as { choices?: Choice[] }).choices?.[0]?.message?.content ?? "").trim();
  return { text: text || null, model };
}

export interface ToolCall { id: string; type: "function"; function: { name: string; arguments: string }; extra_content?: unknown }
export interface AssistantTurn { role: "assistant"; content?: string | null; tool_calls?: ToolCall[] }

/**
 * One step of a function-calling loop. The assistant message is returned exactly
 * as Gemini sent it: Gemini 3 attaches thought signatures to tool calls that must
 * be sent back unchanged on the next step.
 */
export async function geminiToolTurn(input: GenerateInput): Promise<{ message: AssistantTurn; model: string }> {
  const { res, model } = await request(input, false);
  let data = (await res.json()) as unknown;
  if (Array.isArray(data)) data = data[0];
  const message = ((data as { choices?: { message?: AssistantTurn }[] }).choices?.[0]?.message ?? { role: "assistant", content: null }) as AssistantTurn;
  return { message: { ...message, role: "assistant" }, model };
}

/** The last Google Search attempt, for /health (no extra quota spent on checking). */
export interface SearchStatus { at: string; ok: boolean; model?: string; sources?: number; error?: string }
export const SEARCH_STATUS_KEY = "gemini:search";

// Grounding has its own (small) free quota per model, so search walks through several.
const SEARCH_MODELS = ["gemini-3-flash-preview", "gemini-3.5-flash", "gemini-flash-latest", "gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3.1-flash-lite"];

/**
 * Google Search grounding (native endpoint): Gemini searches the web and answers
 * with the sources it used. Throws when search isn't available to this key.
 */
export async function geminiSearch(question: string, opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<{ text: string; sources: { title: string; url: string }[]; queries: string[]; model: string }> {
  const key = geminiKey();
  if (!key) throw new GeminiError(0, "GEMINI_API_KEY is not set on the server.", [], "NO_KEY");
  const fetchImpl = opts.fetchImpl ?? fetch;
  const tried: string[] = [];
  let last: GeminiError | null = null;
  const errors: string[] = [];
  const deadline = Date.now() + (opts.timeoutMs ?? 35_000);
  for (const model of SEARCH_MODELS) {
    if (last) errors.push(`${tried.at(-1)}: ${last.status || ""} ${last.message.slice(0, 80)}`.trim());
    const left = deadline - Date.now();
    if (left < 3_000) break;
    tried.push(model);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), Math.min(15_000, left));
    try {
      const res = await fetchImpl(`${base()}/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({ contents: [{ role: "user", parts: [{ text: question }] }], tools: [{ google_search: {} }], generationConfig: { temperature: 0.2 } }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        last = parseError(res.status, await res.text(), [...tried]);
        if (isKeyProblem(last)) throw last;
        continue;
      }
      type Grounded = { candidates?: { content?: { parts?: { text?: string }[] }; groundingMetadata?: { webSearchQueries?: string[]; groundingChunks?: { web?: { uri?: string; title?: string } }[] } }[] };
      const c = ((await res.json()) as Grounded).candidates?.[0];
      const text = (c?.content?.parts ?? []).map((p) => p.text ?? "").join("").trim();
      if (!text) {
        last = new GeminiError(0, "Search returned nothing", [...tried], "EMPTY");
        continue;
      }
      const sources = (c?.groundingMetadata?.groundingChunks ?? [])
        .map((g) => ({ title: g.web?.title ?? "", url: g.web?.uri ?? "" }))
        .filter((x) => x.url)
        .slice(0, 6);
      void kvSet(SEARCH_STATUS_KEY, { at: new Date().toISOString(), ok: true, model, sources: sources.length } satisfies SearchStatus, 7 * 86_400).catch(() => {});
      return { text, sources, queries: c?.groundingMetadata?.webSearchQueries ?? [], model };
    } catch (e) {
      if (e instanceof GeminiError) {
        if (isKeyProblem(e)) throw e;
        last = e;
      } else last = new GeminiError(0, (e as Error).message, [...tried], "NETWORK");
    } finally {
      clearTimeout(timer);
    }
  }
  if (last && !errors.some((e) => e.startsWith(`${tried.at(-1)}:`))) errors.push(`${tried.at(-1)}: ${last.status || ""} ${last.message.slice(0, 80)}`.trim());
  void kvSet(SEARCH_STATUS_KEY, { at: new Date().toISOString(), ok: false, error: errors.join(" | ").slice(0, 600) } satisfies SearchStatus, 7 * 86_400).catch(() => {});
  throw new GeminiError(last?.status ?? 0, errors.length ? `Google Search unavailable · ${errors.join(" | ")}` : "Search is unavailable.", tried, last?.code);
}

/** Structured output: parses the model's JSON (schema-constrained when a schema is given). */
export async function geminiJson<T>(input: GenerateInput): Promise<{ data: T; model: string }> {
  const { text, model } = await geminiGenerate({ ...input, json: true });
  if (!text) throw new GeminiError(0, "Gemini returned no content.", [model], "EMPTY");
  const m = text.match(/[\[{][\s\S]*[\]}]/);
  try {
    return { data: JSON.parse(m ? m[0] : text) as T, model };
  } catch {
    throw new GeminiError(0, "Gemini returned malformed JSON.", [model], "BAD_JSON");
  }
}

/** Streams plain-text chunks. Model fallback happens before the first byte. */
export async function geminiStream(input: GenerateInput): Promise<{ stream: ReadableStream<Uint8Array>; model: string }> {
  const { res, model } = await request(input, true);
  const upstream = res.body!.getReader();
  const decoder = new TextDecoder();
  const encoder = new TextEncoder();
  let buf = "";
  const stream = new ReadableStream<Uint8Array>({
    async pull(controller) {
      for (;;) {
        const { value, done } = await upstream.read();
        if (done) {
          controller.close();
          return;
        }
        buf += decoder.decode(value, { stream: true });
        let emitted = false;
        let idx: number;
        while ((idx = buf.indexOf("\n")) >= 0) {
          const line = buf.slice(0, idx).trim();
          buf = buf.slice(idx + 1);
          if (!line.startsWith("data:")) continue;
          const payload = line.slice(5).trim();
          if (!payload || payload === "[DONE]") continue;
          try {
            const text = (JSON.parse(payload) as { choices?: Choice[] }).choices?.[0]?.delta?.content;
            if (text) {
              controller.enqueue(encoder.encode(text));
              emitted = true;
            }
          } catch {}
        }
        if (emitted) return;
      }
    },
    cancel() {
      upstream.cancel().catch(() => {});
    },
  });
  return { stream, model };
}

/** Back-compatible helper: null when no key is configured, throws GeminiError on API failure. */
export async function geminiStatement(prompt: string, fetchImpl?: typeof fetch): Promise<string | null> {
  if (!geminiKey()) return null;
  return (await geminiGenerate({ prompt, temperature: 0.4, maxOutputTokens: 1024, fetchImpl })).text;
}

/** Wrap raw 16-bit mono PCM in a WAV header so browsers can play it. */
export function pcmToWav(pcm: Uint8Array, sampleRate = 24_000): Uint8Array {
  const out = new Uint8Array(44 + pcm.length);
  const v = new DataView(out.buffer);
  const w = (o: number, s: string) => [...s].forEach((c, i) => v.setUint8(o + i, c.charCodeAt(0)));
  w(0, "RIFF"); v.setUint32(4, 36 + pcm.length, true); w(8, "WAVE"); w(12, "fmt ");
  v.setUint32(16, 16, true); v.setUint16(20, 1, true); v.setUint16(22, 1, true);
  v.setUint32(24, sampleRate, true); v.setUint32(28, sampleRate * 2, true); v.setUint16(32, 2, true); v.setUint16(34, 16, true);
  w(36, "data"); v.setUint32(40, pcm.length, true);
  out.set(pcm, 44);
  return out;
}

/** Qadam's spoken voice (native TTS). Returns WAV bytes, or throws so the browser voice can take over. */
export async function geminiSpeak(text: string, opts: { voice?: string; fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<Uint8Array> {
  const key = geminiKey();
  if (!key) throw new GeminiError(0, "GEMINI_API_KEY is not set on the server.", [], "NO_KEY");
  const fetchImpl = opts.fetchImpl ?? fetch;
  const tried: string[] = [];
  let last: GeminiError | null = null;
  for (const model of [process.env.GEMINI_TTS_MODEL?.trim(), ...TTS_MODELS].filter((m): m is string => Boolean(m))) {
    tried.push(model);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 20_000);
    try {
      const res = await fetchImpl(`${base()}/models/${model}:generateContent`, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: JSON.stringify({
          contents: [{ parts: [{ text: `Say this with big, bright energy — upbeat, cheerful and excited, a lively, friendly young woman cheering a student on, with a quick bouncy pace and a smile in the voice: ${text}` }] }],
          generationConfig: { responseModalities: ["AUDIO"], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: opts.voice || process.env.GEMINI_TTS_VOICE?.trim() || "Zephyr" } } } },
        }),
        signal: ctrl.signal,
      });
      if (!res.ok) {
        last = parseError(res.status, await res.text(), [...tried]);
        if (isKeyProblem(last)) throw last;
        continue;
      }
      const data = (await res.json()) as { candidates?: { content?: { parts?: { inlineData?: { mimeType?: string; data?: string } }[] } }[] };
      const inline = data.candidates?.[0]?.content?.parts?.find((p) => p.inlineData?.data)?.inlineData;
      if (!inline?.data) {
        last = new GeminiError(0, "No audio in response", [...tried], "EMPTY");
        continue;
      }
      const bytes = Uint8Array.from(Buffer.from(inline.data, "base64"));
      if (/wav/i.test(inline.mimeType ?? "")) return bytes;
      const rate = Number(/rate=(\d+)/i.exec(inline.mimeType ?? "")?.[1] ?? 24_000);
      return pcmToWav(bytes, rate);
    } catch (e) {
      if (e instanceof GeminiError) {
        if (isKeyProblem(e)) throw e;
        last = e;
      } else last = new GeminiError(0, (e as Error).message, [...tried], "NETWORK");
    } finally {
      clearTimeout(timer);
    }
  }
  throw last ?? new GeminiError(0, "No speech model responded.", tried);
}

export async function geminiPing(): Promise<{ ok: boolean; keySet: boolean; model?: string; latencyMs?: number; error?: string; code?: string; tried?: string[] }> {
  if (!geminiKey()) return { ok: false, keySet: false, error: "GEMINI_API_KEY is not set in the environment." };
  const t0 = Date.now();
  try {
    const { text, model } = await geminiGenerate({ prompt: "Reply with the single word: ok", maxOutputTokens: 16, timeoutMs: 15_000, tier: "fast" });
    return { ok: Boolean(text), keySet: true, model, latencyMs: Date.now() - t0 };
  } catch (e) {
    const err = e as GeminiError;
    return { ok: false, keySet: true, error: `HTTP ${err.status || "—"}: ${err.message}`, code: err.code, tried: err.tried, latencyMs: Date.now() - t0 };
  }
}

/** Short, human explanation of a Gemini failure for the UI. */
export function explainGeminiError(e: unknown): string {
  const err = e as GeminiError;
  // Operators read the details in the logs; students only ever see one calm sentence.
  console.warn("[gemini]", err?.status, err?.code, err?.message, err?.tried);
  if (err?.status === 429) return "Lots of students are using Qadam right now. Please try again in a minute.";
  return "Qadam is having trouble right now. Please try again in a moment.";
}
