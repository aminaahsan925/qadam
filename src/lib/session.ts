import { kvGet, kvSet } from "./kv.ts";

/**
 * Bump when sessions minted by older code must stop working. Version 2 is the
 * first where every session proves the email belongs to the person: Google
 * OAuth, or a code sent to the inbox.
 */
export const SESSION_VERSION = 2;

export interface Session {
  email: string;
  name: string;
  signedUpAt: string;
  provider: "google" | "email";
  /** When the student accepted the privacy policy and terms (and confirmed age or guardian consent). */
  consentAt?: string;
  v?: number;
  /** Session epoch: signing out everywhere or deleting the account raises it, which ends older sessions. */
  ep?: number;
}

const epochKey = (email: string) => `session-epoch:${email.toLowerCase()}`;

export async function sessionEpoch(email: string): Promise<number> {
  return (await kvGet<number>(epochKey(email), { fresh: true })) ?? 0;
}

/** Ends every existing session for this account (all devices). */
export async function endAllSessions(email: string): Promise<void> {
  await kvSet(epochKey(email), (await sessionEpoch(email)) + 1);
}

export function makeSession(email: string, name: string, provider: "google" | "email", extra: { consentAt?: string; ep?: number } = {}): Session {
  return {
    email: email.toLowerCase(),
    name: name || email.split("@")[0],
    signedUpAt: new Date().toISOString(),
    provider,
    consentAt: extra.consentAt,
    v: SESSION_VERSION,
    ep: extra.ep ?? 0,
  };
}

/** A session is valid when it was minted by current code and wasn't ended since. */
export async function validSession(session: Session | null): Promise<Session | null> {
  if (!session?.email || session.v !== SESSION_VERSION) return null;
  if ((session.ep ?? 0) < (await sessionEpoch(session.email))) return null;
  return session;
}
