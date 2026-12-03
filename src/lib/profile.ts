import { cookies } from "next/headers";
import type { Profile } from "./types.ts";
import { currentSession, SESSION_COOKIE_OPTIONS, type Session } from "./auth.ts";
import { seal, unseal } from "./seal.ts";
import { kvGet, kvSet } from "./kv.ts";
import { registerStudent } from "./agent/daily.ts";
import { DEMO_PROFILE, getProfile as readLocalProfile } from "./store.ts";

/**
 * Where a student's profile lives:
 *   1. a signed cookie (works on Vercel with zero setup; CV text is left out to stay under 4 KB)
 *   2. the key/value store (all devices, when KV is configured; includes CV text)
 * The newest copy wins. With neither, the demo profile is used and the student
 * is sent through onboarding.
 */

export const PROFILE_COOKIE = "qadam_profile";

interface StoredProfile {
  email: string;
  updatedAt: string;
  profile: Profile;
}

export interface ProfileRecord {
  profile: Profile;
  own: boolean;
  source: "cookie" | "kv" | "demo";
  updatedAt?: string;
}

const kvKey = (email: string) => `profile:${email.toLowerCase()}`;

export async function profileFor(session: Session | null): Promise<ProfileRecord> {
  if (!session) return { profile: await readLocalProfile(), own: false, source: "demo" };
  let fromCookie: StoredProfile | null = null;
  try {
    fromCookie = unseal<StoredProfile>((await cookies()).get(PROFILE_COOKIE)?.value);
  } catch {}
  if (fromCookie && fromCookie.email !== session.email) fromCookie = null;
  const fromKv = await kvGet<StoredProfile>(kvKey(session.email));

  const newest = [fromCookie, fromKv].filter((x): x is StoredProfile => Boolean(x?.profile)).sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))[0];
  if (newest) {
    // The cookie never carries the CV; borrow it from the store copy when that one has it.
    const cvText = newest.profile.cvText ?? fromKv?.profile.cvText;
    return { profile: { ...newest.profile, cgpa: Math.round(Number(newest.profile.cgpa) * 100) / 100, cvText }, own: true, source: newest === fromCookie ? "cookie" : "kv", updatedAt: newest.updatedAt };
  }
  return { profile: { ...DEMO_PROFILE, name: session.name || DEMO_PROFILE.name }, own: false, source: "demo" };
}

/** The signed-in student's profile (or the demo profile). */
export async function currentProfile(): Promise<Profile> {
  return (await profileFor(await currentSession())).profile;
}

/** Route handlers only: cookies can be set there, not during rendering. */
export async function persistProfile(session: Session, profile: Profile): Promise<{ cookie: boolean; kv: boolean }> {
  const updatedAt = new Date().toISOString();
  const record: StoredProfile = { email: session.email, updatedAt, profile };
  const kv = await kvSet(kvKey(session.email), record);
  await registerStudent(session.email).catch(() => {});
  let cookie = false;
  try {
    const { cvText: _cv, ...light } = profile;
    const value = seal({ email: session.email, updatedAt, profile: light } satisfies StoredProfile);
    if (value.length < 3800) {
      (await cookies()).set(PROFILE_COOKIE, value, SESSION_COOKIE_OPTIONS);
      cookie = true;
    }
  } catch {}
  return { cookie, kv };
}
