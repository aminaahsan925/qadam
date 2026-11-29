import { cookies } from "next/headers";
import { promises as fs } from "fs";
import path from "path";
import type { Profile } from "./types.ts";

const USERS_FILE = path.join(process.cwd(), "data", "users.json");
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

interface UsersDb {
  users: Record<string, UserRecord>;
}

async function readDb(): Promise<UsersDb> {
  try {
    return JSON.parse(await fs.readFile(USERS_FILE, "utf8")) as UsersDb;
  } catch {
    return { users: {} };
  }
}
async function writeDb(db: UsersDb) {
  await fs.mkdir(path.dirname(USERS_FILE), { recursive: true });
  await fs.writeFile(USERS_FILE, JSON.stringify(db, null, 2));
}

export async function signIn(email: string, name: string, provider: "google" | "email"): Promise<Session> {
  const db = await readDb();
  const key = email.toLowerCase();
  const existing = db.users[key];
  const session: Session = existing?.session ?? {
    email: key,
    name,
    signedUpAt: new Date().toISOString(),
    provider,
  };
  db.users[key] = existing ?? { session, onboarded: false };
  await writeDb(db);
  (await cookies()).set(COOKIE, key, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 60 * 60 * 24 * 30,
  });
  return session;
}

export async function signOut() {
  (await cookies()).delete(COOKIE);
}

export async function currentSession(): Promise<Session | null> {
  const key = (await cookies()).get(COOKIE)?.value;
  if (!key) return null;
  const db = await readDb();
  return db.users[key]?.session ?? null;
}

export async function currentUser(): Promise<UserRecord | null> {
  const key = (await cookies()).get(COOKIE)?.value;
  if (!key) return null;
  const db = await readDb();
  return db.users[key] ?? null;
}

export async function saveUserProfile(email: string, profile: Profile) {
  const db = await readDb();
  const key = email.toLowerCase();
  const u = db.users[key];
  if (!u) return;
  u.profile = profile;
  u.onboarded = true;
  await writeDb(db);
}
