import { createHmac, timingSafeEqual } from "node:crypto";

/**
 * Tamper-proof cookie values: base64url(JSON) + "." + HMAC-SHA256 signature.
 * The payload is readable but any edit invalidates it.
 */

const DEV_SECRET = "qadam-dev-secret-set-AUTH_SECRET-in-production";

export function authSecret(): string {
  return (
    process.env.AUTH_SECRET?.trim() ||
    process.env.NEXTAUTH_SECRET?.trim() ||
    (process.env.GOOGLE_CLIENT_SECRET?.trim() ? `qadam:${process.env.GOOGLE_CLIENT_SECRET.trim()}` : DEV_SECRET)
  );
}

/** True when cookies are signed with the built-in development secret. */
export function usingDevSecret(): boolean {
  return authSecret() === DEV_SECRET;
}

const sign = (data: string) => createHmac("sha256", authSecret()).update(data).digest("base64url");

export function seal(value: unknown): string {
  const data = Buffer.from(JSON.stringify(value), "utf8").toString("base64url");
  return `${data}.${sign(data)}`;
}

export function unseal<T>(raw: string | undefined | null): T | null {
  if (!raw) return null;
  const dot = raw.lastIndexOf(".");
  if (dot <= 0) return null; // legacy unsigned cookie
  const data = raw.slice(0, dot);
  const given = Buffer.from(raw.slice(dot + 1));
  const expected = Buffer.from(sign(data));
  if (given.length !== expected.length || !timingSafeEqual(given, expected)) return null;
  try {
    return JSON.parse(Buffer.from(data, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}
