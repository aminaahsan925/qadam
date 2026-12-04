import { kvGet, kvDel } from "./kv.ts";
import { endAllSessions } from "./session.ts";
import { forgetContact } from "./reminders.ts";

/**
 * Everything Qadam keeps about one student, keyed by their address. Cached drafts
 * and preparation plans are stored under a one-way hash with an expiry (7 days at
 * most) and are not listed here; they disappear on their own.
 */
const keys = (email: string) => {
  const e = email.toLowerCase();
  return { profile: `profile:${e}`, contact: `contact:${e}`, queue: `queue:${e}`, otp: `otp:${e}` };
};

export async function exportAccount(email: string, extra: Record<string, unknown> = {}) {
  const k = keys(email);
  const [profile, contact, queue] = await Promise.all([kvGet(k.profile, { fresh: true }), kvGet(k.contact, { fresh: true }), kvGet(k.queue, { fresh: true })]);
  return { exportedAt: new Date().toISOString(), email: email.toLowerCase(), ...extra, profile, reminders: contact, applications: queue };
}

/** Deletes the student's records and ends every session they have, on every device. */
export async function deleteAccount(email: string): Promise<void> {
  const k = keys(email);
  await Promise.all([kvDel(k.profile), kvDel(k.queue), kvDel(k.otp), forgetContact(email)]);
  await endAllSessions(email);
}
