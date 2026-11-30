/**
 * One Gemini client for every agent (Scribe, Advisor chat, Rehearser).
 *
 *  - Key sent in the x-goog-api-key header, never in the URL (keeps it out of logs).
 *  - Tries the configured model, then current stable Flash models. Moves on when a
 *    model is missing (404), rate limited (429), overloaded (5xx) or times out.
 *  - Stops immediately on key problems (400 API_KEY_INVALID / 401 / 403) and remembers
 *    that for a minute, so a bad key costs one request, not one per draft.
 *  - Remembers the last model that worked and tries it first.
 */

const DEFAULT_MODELS = ["gemini-2.5-flash", "gemini-flash-latest", "gemini-2.5-flash-lite", "gemini-2.0-flash"];
const BASE = "https://generativelanguage.googleapis.com/v1beta/models";

export function geminiKey(): string | null {
  const raw = process.env.GEMINI_API_KEY ?? process.env.GOOGLE_API_KEY ?? process.env.GOOGLE_GENERATIVE_AI_API_KEY;
  const key = raw?.trim().replace(/^["']|["']$/g, "");
  return key ? key : null;
}

export function geminiModels(): string[] {
  const pinned = process.env.GEMINI_MODEL?.trim();
  const state = g.__qadamGemini;
  const order = [pinned, state?.lastGood, ...DEFAULT_MODELS].filter((m): m is string => Boolean(m));
  return [...new Set(order)];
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

type State = { lastGood?: string; authFailUntil?: number; authError?: GeminiError };
const g = globalThis as typeof globalThis & { __qadamGemini?: State };
const state = (): State => (g.__qadamGemini ??= {});

export interface GenerateInput {
  system?: string;
  prompt?: string;
  contents?: { role: "user" | "model"; parts: { text: string }[] }[];
  temperature?: number;
  maxOutputTokens?: number;
  json?: boolean;
  timeoutMs?: number;
  fetchImpl?: typeof fetch;
}

function body(model: string, input: GenerateInput) {
  const generationConfig: Record<string, unknown> = {
    temperature: input.temperature ?? 0.4,
    maxOutputTokens: input.maxOutputTokens ?? 1024,
  };
  // 2.5 models think by default and spend the output budget on it; drafting doesn't need that.
  if (/^gemini-2\.5/.test(model)) generationConfig.thinkingConfig = { thinkingBudget: 0 };
  if (input.json) generationConfig.responseMimeType = "application/json";
  return JSON.stringify({
    ...(input.system ? { systemInstruction: { parts: [{ text: input.system }] } } : {}),
    contents: input.contents ?? [{ role: "user", parts: [{ text: input.prompt ?? "" }] }],
    generationConfig,
  });
}

function parseError(status: number, text: string, tried: string[]): GeminiError {
  try {
    const j = JSON.parse(text) as { error?: { message?: string; status?: string; details?: { reason?: string }[] } };
    const reason = j.error?.details?.find((d) => d.reason)?.reason;
    return new GeminiError(status, j.error?.message ?? text.slice(0, 300), tried, reason ?? j.error?.status);
  } catch {
    return new GeminiError(status, text.slice(0, 300) || `HTTP ${status}`, tried);
  }
}

const isKeyProblem = (e: GeminiError) =>
  e.status === 401 || e.status === 403 || (e.status === 400 && /API_KEY|api key/i.test(`${e.code} ${e.message}`));

/** POST to Gemini with model fallback. Returns the first successful Response and the model used. */
async function request(method: "generateContent" | "streamGenerateContent", input: GenerateInput): Promise<{ res: Response; model: string }> {
  const key = geminiKey();
  if (!key) throw new GeminiError(0, "GEMINI_API_KEY is not set on the server.", [], "NO_KEY");
  const st = state();
  if (st.authFailUntil && st.authFailUntil > Date.now() && st.authError) throw st.authError;

  const fetchImpl = input.fetchImpl ?? fetch;
  const tried: string[] = [];
  let last: GeminiError | null = null;
  for (const model of geminiModels()) {
    tried.push(model);
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), input.timeoutMs ?? 25_000);
    try {
      const url = `${BASE}/${model}:${method}${method === "streamGenerateContent" ? "?alt=sse" : ""}`;
      const res = await fetchImpl(url, {
        method: "POST",
        headers: { "content-type": "application/json", "x-goog-api-key": key },
        body: body(model, input),
        signal: ctrl.signal,
      });
      if (res.ok) {
        st.lastGood = model;
        st.authFailUntil = undefined;
        // Keep the abort timer alive for streams only until headers arrived.
        clearTimeout(timer);
        return { res, model };
      }
      last = parseError(res.status, await res.text(), [...tried]);
      if (isKeyProblem(last)) {
        st.authFailUntil = Date.now() + 60_000;
        st.authError = last;
        throw last;
      }
      if (last.status === 400) throw last;
    } catch (e) {
      if (e instanceof GeminiError && (isKeyProblem(e) || e.status === 400)) throw e;
      if (!(e instanceof GeminiError)) {
        last = new GeminiError(0, (e as Error).name === "AbortError" ? "Gemini timed out" : (e as Error).message, [...tried], "NETWORK");
      }
    } finally {
      clearTimeout(timer);
    }
  }
  throw last ?? new GeminiError(0, "No Gemini model responded.", tried);
}

type Candidate = { content?: { parts?: { text?: string }[] }; finishReason?: string };
const textOf = (j: { candidates?: Candidate[] }) =>
  j.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("") ?? "";

/** One-shot generation. Returns null text when the model returned nothing usable (e.g. safety block). */
export async function geminiGenerate(input: GenerateInput): Promise<{ text: string | null; model: string }> {
  const { res, model } = await request("generateContent", input);
  const data = (await res.json()) as { candidates?: Candidate[] };
  const text = textOf(data).trim();
  return { text: text || null, model };
}

/** Streams plain text chunks. Fallback happens before the first byte, so the stream itself never switches model. */
export async function geminiStream(input: GenerateInput): Promise<{ stream: ReadableStream<Uint8Array>; model: string }> {
  const { res, model } = await request("streamGenerateContent", input);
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
        while ((idx = buf.search(/\r?\n\r?\n/)) >= 0) {
          const block = buf.slice(0, idx).trim();
          buf = buf.slice(idx).replace(/^\r?\n\r?\n/, "");
          if (!block.startsWith("data:")) continue;
          try {
            const text = textOf(JSON.parse(block.slice(5).trim()));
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

export async function geminiPing(): Promise<{ ok: boolean; keySet: boolean; model?: string; latencyMs?: number; error?: string; code?: string; tried?: string[] }> {
  if (!geminiKey()) return { ok: false, keySet: false, error: "GEMINI_API_KEY is not set in the environment." };
  const t0 = Date.now();
  try {
    const { text, model } = await geminiGenerate({ prompt: "Reply with the single word: ok", maxOutputTokens: 16, timeoutMs: 12_000 });
    return { ok: Boolean(text), keySet: true, model, latencyMs: Date.now() - t0 };
  } catch (e) {
    const err = e as GeminiError;
    return { ok: false, keySet: true, error: `HTTP ${err.status || "—"}: ${err.message}`, code: err.code, tried: err.tried, latencyMs: Date.now() - t0 };
  }
}

/** Short, human explanation of a Gemini failure for the UI. */
export function explainGeminiError(e: unknown): string {
  const err = e as GeminiError;
  if (err?.code === "NO_KEY") return "AI is offline (no GEMINI_API_KEY on the server).";
  if (isKeyProblem(err)) return "The Gemini API key was rejected. Check it in your Vercel environment variables.";
  if (err?.status === 429) return "Gemini's free-tier rate limit was hit. Try again in a minute.";
  if (err?.status >= 500 || err?.code === "NETWORK") return "Gemini is temporarily unreachable.";
  return `Gemini error: ${err?.message ?? String(e)}`;
}
