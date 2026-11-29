/**
 * Live drafting via Google Gemini. Falls back silently when GEMINI_API_KEY
 * is not set. The free tier (15 RPM) is enough for a hackathon demo.
 *
 * Model: gemini-2.0-flash — fast, low cost, good enough for a 300-word draft.
 */
export async function geminiStatement(prompt: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const key = process.env.GEMINI_API_KEY;
  if (!key) return null;
  const url = `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.0-flash:generateContent?key=${key}`;
  const res = await fetchImpl(url, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({
      contents: [{ role: "user", parts: [{ text: prompt }] }],
      generationConfig: { temperature: 0.4, maxOutputTokens: 900 },
    }),
  });
  if (!res.ok) throw new Error(`Gemini API error ${res.status}`);
  const data = (await res.json()) as { candidates?: { content?: { parts?: { text?: string }[] } }[] };
  const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text).filter(Boolean).join("").trim();
  return text || null;
}
