import { randomBytes, scrypt as scryptCb, timingSafeEqual } from "node:crypto";
import { promisify } from "node:util";
import { kvGet, kvSet } from "./kv.ts";

/** Email + password accounts. Passwords are stored only as salted scrypt hashes. */
const scrypt = promisify(scryptCb) as (pw: string, salt: Buffer, len: number) => Promise<Buffer>;
const key = (email: string) => `account:${email.trim().toLowerCase()}`;

export interface Account { email: string; name: string; salt: string; hash: string; createdAt: string }

export const MIN_PASSWORD = 8;

export function passwordProblem(pw: string): string | null {
  if (pw.length < MIN_PASSWORD) return `Use at least ${MIN_PASSWORD} characters for your password.`;
  if (pw.length > 200) return "That password is too long.";
  return null;
}

async function hashPassword(pw: string, salt: Buffer): Promise<Buffer> {
  return scrypt(pw.normalize("NFKC"), salt, 64);
}

export async function findAccount(email: string): Promise<Account | null> {
  return kvGet<Account>(key(email), { fresh: true });
}

export async function createAccount(email: string, name: string, password: string): Promise<Account | "exists"> {
  if (await findAccount(email)) return "exists";
  const salt = randomBytes(16);
  const hash = await hashPassword(password, salt);
  const acct: Account = { email: email.toLowerCase(), name, salt: salt.toString("base64"), hash: hash.toString("base64"), createdAt: new Date().toISOString() };
  const ok = await kvSet(key(email), acct);
  if (!ok) throw new Error("Couldn't save your account. Please try again.");
  return acct;
}

/** The account if the password is right, else null (same answer for "no such account"). */
export async function checkPassword(email: string, password: string): Promise<Account | null> {
  const acct = await findAccount(email);
  // Hash anyway when there's no account, so timing doesn't reveal which emails exist.
  const salt = acct ? Buffer.from(acct.salt, "base64") : randomBytes(16);
  const got = await hashPassword(password, salt);
  if (!acct || !acct.hash) return null; // Google-only accounts have no password
  const want = Buffer.from(acct.hash, "base64");
  return want.length === got.length && timingSafeEqual(want, got) ? acct : null;
}

/** A Google sign-in claims the email, so nobody can later make a password account for it. */
export async function reserveForGoogle(email: string, name: string): Promise<void> {
  if (await findAccount(email)) return;
  await kvSet(key(email), { email: email.toLowerCase(), name, salt: "", hash: "", createdAt: new Date().toISOString(), google: true });
}
