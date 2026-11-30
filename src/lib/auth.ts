import { cookies } from "next/headers";
import { seal, unseal } from "./seal.ts";

const COOKIE = "qadam_session";

export interface Session {
  email: string;
  name: string;
  signedUpAt: string;
  provider: "google" | "email";
}

/**
 * Stateless, cookie-only auth. The session lives in the cookie itself, so
 * nothing is written to disk (Vercel's filesystem is read-only), and it is
 * HMAC-signed (see seal.ts) so it cannot be edited to impersonate someone.
 */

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

/** Signed cookie value for a session. */
export function encodeSession(session: Session): string {
  return seal(session);
}

export async function signIn(email: string, name: string, provider: "google" | "email"): Promise<Session> {
  const session = makeSession(email, name, provider);
  (await cookies()).set(COOKIE, seal(session), SESSION_COOKIE_OPTIONS);
  return session;
}

export async function signOut() {
  const jar = await cookies();
  jar.delete(COOKIE);
  jar.delete("qadam_profile");
}

export async function currentSession(): Promise<Session | null> {
  let raw: string | undefined;
  try {
    raw = (await cookies()).get(COOKIE)?.value;
  } catch {
    return null; // outside a request (tests, build)
  }
  if (!raw) return null;
  const session = unseal<Session>(raw);
  return session?.email ? session : null;
}
