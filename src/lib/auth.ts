import { cookies } from "next/headers";
import type { Profile } from "./types.ts";

const COOKIE = "qadam_session";

export interface Session {
  email: string;
  name: string;
  signedUpAt: string;
  provider: "google" | "email";
}

export interface UserRecord {
  session: Session;
  profile?: Profile;
  onboarded: boolean;
}

/**
 * Stateless, cookie-only auth for the Builtathon demo.
 *
 * The session is serialised into the cookie itself, so nothing is
 * written to disk. Vercel's serverless filesystem is read-only, which
 * broke the previous JSON-backed store. This version works both on
 * Vercel and locally without any external database.
 *
 * Production hardening would replace the raw cookie with a signed
 * iron-session or Supabase auth; the surface area here stays the same,
 * so the callers in the app don't change.
 */

function encode(payload: object): string {
  return Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
}
function decode<T>(value: string): T | null {
  try {
    return JSON.parse(Buffer.from(value, "base64url").toString("utf8")) as T;
  } catch {
    return null;
  }
}

export const SESSION_COOKIE = COOKIE;

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: true,
  maxAge: 60 * 60 * 24 * 30,
};

export function makeSession(email: string, name: string, provider: "google" | "email"): Session {
  return {
    email: email.toLowerCase(),
    name: name || email.split("@")[0],
    signedUpAt: new Date().toISOString(),
    provider,
  };
}

/** Serialise a session into the cookie value used by SESSION_COOKIE. */
export function encodeSession(session: Session): string {
  return encode(session);
}

export async function signIn(email: string, name: string, provider: "google" | "email"): Promise<Session> {
  const session = makeSession(email, name, provider);
  (await cookies()).set(COOKIE, encode(session), SESSION_COOKIE_OPTIONS);
  return session;
}

export async function signOut() {
  (await cookies()).delete(COOKIE);
}

export async function currentSession(): Promise<Session | null> {
  const raw = (await cookies()).get(COOKIE)?.value;
  if (!raw) return null;
  // Legacy cookies (pre-redesign) stored only an email string. Treat them as signed out.
  if (!raw.includes(".") && !/^[A-Za-z0-9_-]+$/.test(raw)) return null;
  const session = decode<Session>(raw);
  if (!session || !session.email) return null;
  return session;
}

export async function currentUser(): Promise<UserRecord | null> {
  const session = await currentSession();
  if (!session) return null;
  return { session, onboarded: true };
}

export async function saveUserProfile(_email: string, _profile: Profile) {
  // Stateless build: profiles are not persisted across requests.
  // The /api/profile route writes to the local JSON store used in dev;
  // in production on Vercel it fails silently and the agent falls back
  // to the demo profile.
}
