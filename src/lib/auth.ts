import { cookies } from "next/headers";
import { seal, unseal } from "./seal.ts";
import { makeSession, sessionEpoch, validSession, type Session } from "./session.ts";

export { makeSession, sessionEpoch, endAllSessions, validSession, type Session } from "./session.ts";

const COOKIE = "qadam_session";

/**
 * Cookie sessions, HMAC-signed (see seal.ts) so they can't be edited. Only the
 * sign-in routes mint them, and only after the email was verified; the client
 * never chooses the provider. A per-account epoch in storage (session.ts) lets
 * a student end every session at once.
 */

export const SESSION_COOKIE = COOKIE;

export const SESSION_COOKIE_OPTIONS = {
  httpOnly: true,
  sameSite: "lax" as const,
  path: "/",
  secure: true,
  maxAge: 60 * 60 * 24 * 30,
};

/** Signed cookie value for a session. */
export function encodeSession(session: Session): string {
  return seal(session);
}

/** Call only after the email has been verified (OAuth or a sign-in code). */
export async function signIn(email: string, name: string, provider: "google" | "email", consentAt?: string): Promise<Session> {
  const session = makeSession(email, name, provider, { consentAt, ep: await sessionEpoch(email) });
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
  return validSession(unseal<Session>(raw));
}
