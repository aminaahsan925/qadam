/**
 * Live drafting via Google Gemini. Falls back silently when GEMINI_API_KEY
 * is not set. Tries current and legacy flash model names so a key that
 * only sees one of them still works, and surfaces a precise error when
 * the API refuses the request.
 */
const MODELS = [
  "gemini-2.0-flash",
  "gemini-2.0-flash-001",
  "gemini-1.5-flash",
  "gemini-1.5-flash-002",
  "gemini-1.5-flash-latest",
];

export class GeminiError extends Error {
  status: number;
  tried: string[];
  constructor(status: number, message: string, tried: string[]) {
    super(message);
    this.status = status;
    this.tried = tried;
  }
}

export async function geminiStatement(prompt: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const rawKey = process.env.GEMINI_API_KEY;
  const key = rawKey?.trim();
  if (!key) return null;
  const tried: string[] = [];
  let lastErr: { status: number; body: string } | null = null;

  for (const model of MODELS) {
    tried.push(model);
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`;
    const res = await fetchImpl(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        contents: [{ role: "user", parts: [{ text: prompt }] }],
        generationConfig: { temperature: 0.4, maxOutputTokens: 900 },
      }),
    });
    if (res.ok) {
      const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join("").trim();
      return text || null;
    }
    const body = (await res.text()).slice(0, 400);
    lastErr = { status: res.status, body };
    // 404 = model not available for this key; try the next one. Anything else: stop.
    if (res.status !== 404) break;
  }
  if (lastErr) throw new GeminiError(lastErr.status, lastErr.body, tried);
  return null;
}

export async function geminiPing(): Promise<{ ok: boolean; model?: string; error?: string; keySet: boolean }> {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) return { ok: false, keySet: false, error: "GEMINI_API_KEY is not set in the environment." };
  try {
    const text = await geminiStatement("Say 'ok' and nothing else.");
    return { ok: Boolean(text), model: MODELS[0], keySet: true };
  } catch (e) {
    const err = e as GeminiError;
    return { ok: false, keySet: true, error: `HTTP ${err.status}: ${err.message || "(empty)"} · tried [${err.tried.join(", ")}]` };
  }
}
