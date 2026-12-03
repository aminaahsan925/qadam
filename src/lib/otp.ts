import { createHmac, randomInt, timingSafeEqual } from "node:crypto";
import { kvDel, kvGet, kvSet } from "./kv.ts";
import { authSecret } from "./seal.ts";
import { emailConfigured, sendEmail } from "./notify.ts";
import { isTestAccount } from "./reminders.ts";

/**
 * Email sign-in proves the person owns the address: Qadam emails a 6-digit
 * code, stores only its keyed hash for 10 minutes, and allows 5 guesses.
 */

const TTL_SECONDS = 10 * 60;
const MAX_ATTEMPTS = 5;
const RESEND_MS = 60_000;

interface Pending { hash: string; expiresAt: number; attempts: number; sentAt: number }

const key = (email: string) => `otp:${email.toLowerCase()}`;
const hashCode = (email: string, code: string) => createHmac("sha256", authSecret()).update(`otp:${email.toLowerCase()}:${code}`).digest("base64url");

export type RequestResult =
  | { ok: true; delivered: "email" }
  | { ok: true; delivered: "dev"; devCode: string }
  | { ok: false; status: number; error: string };

/**
 * A code is shown on screen instead of emailed only where no real inbox can be
 * involved: local development without Brevo, and test addresses (example.com,
 * .test) when the caller presents the E2E_LOGIN_SECRET.
 */
function devDelivery(email: string, e2eSecret?: string | null): boolean {
  if (!emailConfigured() && process.env.NODE_ENV !== "production") return true;
  const secret = process.env.E2E_LOGIN_SECRET?.trim();
  return Boolean(secret && e2eSecret && e2eSecret === secret && isTestAccount(email));
}

export async function requestCode(email: string, opts: { e2eSecret?: string | null; now?: number; fetchImpl?: typeof fetch } = {}): Promise<RequestResult> {
  const now = opts.now ?? Date.now();
  const prev = await kvGet<Pending>(key(email), { fresh: true });
  if (prev && prev.expiresAt > now && now - prev.sentAt < RESEND_MS) {
    return { ok: false, status: 429, error: "A code was just sent. Wait a minute before asking for another." };
  }
  const dev = devDelivery(email, opts.e2eSecret);
  if (!dev && !emailConfigured()) {
    return { ok: false, status: 503, error: "Email sign-in isn't available right now. Please continue with Google." };
  }
  if (!dev && isTestAccount(email)) return { ok: false, status: 400, error: "Use a real email address." };

  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  await kvSet(key(email), { hash: hashCode(email, code), expiresAt: now + TTL_SECONDS * 1000, attempts: 0, sentAt: now } satisfies Pending, TTL_SECONDS);
  if (dev) return { ok: true, delivered: "dev", devCode: code };

  const text = `Your Qadam sign-in code is ${code}\n\nIt expires in 10 minutes. If you didn't ask for it, ignore this email.\n\nآپ کا قدم سائن اِن کوڈ: ${code}`;
  const html = `<!doctype html><html><body style="font-family:Arial,Helvetica,sans-serif;max-width:480px;margin:0 auto;padding:24px;color:#000"><p>Your Qadam sign-in code is</p><p style="font-size:32px;font-weight:bold;letter-spacing:6px;margin:12px 0">${code}</p><p style="color:#555">It expires in 10 minutes. If you didn't ask for it, ignore this email.</p><p dir="rtl" style="color:#555">آپ کا قدم سائن اِن کوڈ: ${code}</p></body></html>`;
  const sent = await sendEmail({ to: email, subject: `${code} is your Qadam sign-in code`, html, text }, opts.fetchImpl);
  if (sent.status !== "sent") {
    await kvDel(key(email));
    return { ok: false, status: 502, error: "We couldn't send the code. Please try again, or continue with Google." };
  }
  return { ok: true, delivered: "email" };
}

export async function verifyCode(email: string, code: string, now = Date.now()): Promise<{ ok: true } | { ok: false; error: string }> {
  const pending = await kvGet<Pending>(key(email), { fresh: true });
  if (!pending || pending.expiresAt <= now) return { ok: false, error: "That code has expired. Ask for a new one." };
  if (pending.attempts >= MAX_ATTEMPTS) {
    await kvDel(key(email));
    return { ok: false, error: "Too many wrong codes. Ask for a new one." };
  }
  const given = Buffer.from(hashCode(email, code.replace(/\D/g, "")));
  const expected = Buffer.from(pending.hash);
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) {
    await kvSet(key(email), { ...pending, attempts: pending.attempts + 1 }, Math.max(1, Math.ceil((pending.expiresAt - now) / 1000)));
    return { ok: false, error: "That code isn't right. Check the email and try again." };
  }
  await kvDel(key(email));
  return { ok: true };
}
