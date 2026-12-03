import { kvIncr, storageBackend } from "./kv.ts";

/**
 * Request limits. With Upstash configured they are fixed-window counters in
 * Redis, shared by every serverless instance, so a client can't get a fresh
 * allowance by landing on a new instance. Without it (local development) an
 * in-process sliding window is used.
 */

const g = globalThis as typeof globalThis & { __qadamRate?: Map<string, number[]> };
const hits: Map<string, number[]> = (g.__qadamRate ??= new Map());

export interface Limit { ok: boolean; retryAfterSec: number }

function local(key: string, limit: number, windowMs: number, now: number): Limit {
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

export async function rateLimit(key: string, limit: number, windowMs: number, now = Date.now()): Promise<Limit> {
  if (storageBackend() !== "upstash") return local(key, limit, windowMs, now);
  const bucket = Math.floor(now / windowMs);
  try {
    const n = await kvIncr(`rl:${key}:${bucket}`, Math.ceil(windowMs / 1000) + 1);
    return n <= limit ? { ok: true, retryAfterSec: 0 } : { ok: false, retryAfterSec: Math.ceil(((bucket + 1) * windowMs - now) / 1000) };
  } catch {
    return local(key, limit, windowMs, now); // Redis unreachable: still protect this instance
  }
}

/** Calls to Gemini a student may make per day, across every AI feature. */
export function aiDailyBudget(): number {
  const n = Number(process.env.AI_DAILY_BUDGET);
  return Number.isFinite(n) && n > 0 ? n : 250;
}

/**
 * The limit every AI route applies: a per-feature burst limit plus one daily
 * budget per student, so no single account can run up the Gemini bill.
 * Returns a 429 response to send, or null when the call may go ahead.
 */
export async function aiGuard(email: string, feature: string, limit: number, windowMs: number): Promise<Response | null> {
  const burst = await rateLimit(`${feature}:${email}`, limit, windowMs);
  if (!burst.ok) return tooMany(burst.retryAfterSec);
  const day = await rateLimit(`ai-day:${email}`, aiDailyBudget(), 24 * 3_600_000);
  if (!day.ok) {
    return Response.json(
      { error: "You've reached today's limit for AI help. It resets within 24 hours; everything else in Qadam still works." },
      { status: 429, headers: { "retry-after": String(day.retryAfterSec) } },
    );
  }
  return null;
}

/** First address in X-Forwarded-For (set by Vercel), for limits on signed-out requests. */
export function clientIp(req: Request): string {
  return req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || req.headers.get("x-real-ip") || "unknown";
}

export function tooMany(retryAfterSec: number): Response {
  return Response.json(
    { error: `Too many requests — try again in ${retryAfterSec}s.` },
    { status: 429, headers: { "retry-after": String(retryAfterSec) } },
  );
}
