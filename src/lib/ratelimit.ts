/**
 * In-process sliding-window limiter. Per serverless instance, which is enough
 * to stop a stuck client or a double-click storm from burning the Gemini quota
 * or hammering the RSS sources.
 */
const g = globalThis as typeof globalThis & { __qadamRate?: Map<string, number[]> };
const hits: Map<string, number[]> = (g.__qadamRate ??= new Map());

export function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): { ok: boolean; retryAfterSec: number } {
  const recent = (hits.get(key) ?? []).filter((t) => now - t < windowMs);
  if (recent.length >= limit) {
    hits.set(key, recent);
    return { ok: false, retryAfterSec: Math.ceil((windowMs - (now - recent[0])) / 1000) };
  }
  recent.push(now);
  hits.set(key, recent);
  if (hits.size > 5000) for (const [k, v] of hits) if (!v.some((t) => now - t < windowMs)) hits.delete(k);
  return { ok: true, retryAfterSec: 0 };
}

export function tooMany(retryAfterSec: number): Response {
  return Response.json(
    { error: `Too many requests — try again in ${retryAfterSec}s.` },
    { status: 429, headers: { "retry-after": String(retryAfterSec) } },
  );
}
