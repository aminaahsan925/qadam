/**
 * Optional live drafting. Used only when ANTHROPIC_API_KEY is set.
 * Sonnet 5.5 rewrites the template statement in the student's voice.
 * With no key, the app runs fully offline and this function returns null.
 */
export async function claudeStatement(prompt: string, fetchImpl: typeof fetch = fetch): Promise<string | null> {
  const key = process.env.ANTHROPIC_API_KEY;
  if (!key) return null;
  const res = await fetchImpl("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      "x-api-key": key,
      "anthropic-version": "2023-06-01",
    },
    body: JSON.stringify({
      model: "claude-sonnet-5-5",
      max_tokens: 700,
      messages: [{ role: "user", content: prompt }],
    }),
  });
  if (!res.ok) throw new Error(`Claude API error ${res.status}`);
  const data = (await res.json()) as { content?: { type: string; text?: string }[] };
  const text = data.content?.find((c) => c.type === "text")?.text?.trim();
  return text || null;
}
