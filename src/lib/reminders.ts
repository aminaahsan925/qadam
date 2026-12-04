import type { Profile, MatchResult, Opportunity } from "./types.ts";
import type { Lang } from "./language.ts";
import { kvGet, kvSet, kvDel, kvSAdd, kvSRem, kvSMembers } from "./kv.ts";
import { seal, unseal } from "./seal.ts";
import { rankFeed } from "./matcher.ts";
import { OPPORTUNITIES } from "./opportunities.ts";
import { allOpportunities, readDiscovery } from "./discovery.ts";
import { readQueue, isApplied } from "./autoapply.ts";
import { sendEmail, sendWhatsApp, type SendResult } from "./notify.ts";
import { log, who } from "./log.ts";

/**
 * Opt-in reminders by email and WhatsApp: deadlines within 7, 3 and 1 days, new
 * matching opportunities and hackathons, and a weekly top-3. Only students
 * who gave consent are messaged; every message carries an unsubscribe link.
 */

export interface Contact {
  email: string;
  name: string;
  phone?: string;
  emailOn: boolean;
  whatsappOn: boolean;
  language: Lang;
  consentAt: string;
  /** Opportunity id → the smallest deadline threshold (7, 3 or 1 days) already reminded about. */
  reminded?: Record<string, number>;
  updatedAt: string;
  lastSentAt?: string;
  /** Set once the student clicked the confirmation link (or signed in with Google, which verifies the address). */
  emailVerifiedAt?: string;
  confirmSentAt?: string;
}

const contactKey = (email: string) => `contact:${email.toLowerCase()}`;
/** A Redis set: adding or removing one student is a single command, so concurrent saves can't drop anyone. */
const SUBSCRIBERS = "subscribers:set";
const LEGACY_SUBSCRIBERS = "subscribers";

/** Everyone with reminders on. Moves the old JSON-array list into the set the first time. */
export async function readSubscribers(): Promise<string[]> {
  const legacy = await kvGet<string[]>(LEGACY_SUBSCRIBERS, { fresh: true });
  if (Array.isArray(legacy)) {
    for (const e of legacy) await kvSAdd(SUBSCRIBERS, e);
    await kvDel(LEGACY_SUBSCRIBERS);
  }
  return kvSMembers(SUBSCRIBERS);
}

/** Pakistani formats (0300-1234567, +92 300 1234567, 92300…) and other E.164 numbers → digits only. */
export function normalizePhone(raw: string): string | null {
  const digits = raw.replace(/[^\d+]/g, "");
  let d = digits.replace(/^\+/, "");
  if (/^03\d{9}$/.test(d)) d = `92${d.slice(1)}`;
  else if (/^3\d{9}$/.test(d)) d = `92${d}`;
  else if (/^0092\d{10}$/.test(d)) d = d.slice(2);
  if (!/^\d{10,15}$/.test(d)) return null;
  if (d.startsWith("92") && !/^923\d{9}$/.test(d)) return null; // Pakistani mobiles are 92 3xx xxxxxxx
  return d;
}

export async function readContact(email: string): Promise<Contact | null> {
  return kvGet<Contact>(contactKey(email), { fresh: true });
}

export async function saveContact(c: Contact): Promise<void> {
  await kvSet(contactKey(c.email), c);
  if (c.emailOn || c.whatsappOn) await kvSAdd(SUBSCRIBERS, c.email.toLowerCase());
  else await kvSRem(SUBSCRIBERS, c.email.toLowerCase());
}

/** Account deletion: drop the contact record and the subscription. */
export async function forgetContact(email: string): Promise<void> {
  const e = email.toLowerCase();
  await kvDel(contactKey(e));
  await readSubscribers(); // finish any migration first, so the address can't come back from the old list
  await kvSRem(SUBSCRIBERS, e);
}

export function unsubscribeToken(email: string): string {
  return seal({ e: email.toLowerCase(), a: "unsub" });
}

export async function unsubscribe(token: string): Promise<string | null> {
  const t = unseal<{ e: string; a: string }>(token);
  if (!t || t.a !== "unsub") return null;
  const c = await readContact(t.e);
  if (c) await saveContact({ ...c, emailOn: false, whatsappOn: false, updatedAt: new Date().toISOString() });
  return t.e;
}

export function confirmToken(email: string): string {
  return seal({ e: email.toLowerCase(), a: "confirm" });
}

/** Double opt-in: email reminders start only after the owner of the address clicks the link. */
export async function confirmEmail(token: string, now = new Date()): Promise<string | null> {
  const t = unseal<{ e: string; a: string }>(token);
  if (!t || t.a !== "confirm") return null;
  const c = await readContact(t.e);
  if (!c) return null;
  if (!c.emailVerifiedAt) await saveContact({ ...c, emailVerifiedAt: now.toISOString(), updatedAt: now.toISOString() });
  return t.e;
}

const CONFIRM: Record<Lang, { subject: string; body: (name: string) => string; button: string; ignore: string }> = {
  en: { subject: "Confirm your Qadam reminders", body: (n) => `Salam ${n}! Tap below to confirm that Qadam may email you about deadlines and new opportunities.`, button: "Yes, send me reminders", ignore: "Didn't ask for this? Ignore this email and nothing will be sent." },
  roman: { subject: "Qadam reminders confirm karein", body: (n) => `Assalam o alaikum ${n}! Neeche tap kar ke confirm karein ke Qadam aap ko deadlines aur naye mauqon ki email bhej sakta hai.`, button: "Haan, reminders bhejein", ignore: "Agar aap ne yeh nahi manga to is email ko ignore karein, kuch nahi bheja jaye ga." },
  ur: { subject: "قدم کی یاد دہانیوں کی تصدیق کریں", body: (n) => `السلام علیکم ${n}! نیچے ٹیپ کر کے تصدیق کریں کہ قدم آپ کو ڈیڈ لائنز اور نئے مواقع کی ای میل بھیج سکتا ہے۔`, button: "جی ہاں، یاد دہانیاں بھیجیں", ignore: "اگر آپ نے یہ نہیں مانگا تو اس ای میل کو نظر انداز کریں۔" },
  pa: { subject: "قدم دیاں یاد دہانیاں پکیاں کرو", body: (n) => `السلام علیکم ${n}! تھلے ٹیپ کر کے پکا کرو کہ قدم تہانوں ڈیڈلائناں تے نویں موقعیاں دی ای میل بھیج سکدا اے۔`, button: "ہاں، یاد دہانیاں بھیجو", ignore: "جے تسیں ایہ نئیں منگیا تے ایس ای میل نوں چھڈ دیو۔" },
};

/** Sends the one-time confirmation email (at most once every 10 minutes per address). */
export async function sendConfirmation(contact: Contact, origin?: string, fetchImpl?: typeof fetch, now = new Date()): Promise<SendResult> {
  if (isTestAccount(contact.email)) return { channel: "email", status: "not_configured", detail: "Test account — not messaged." };
  if (contact.confirmSentAt && now.getTime() - Date.parse(contact.confirmSentAt) < 10 * 60_000) return { channel: "email", status: "unconfirmed", detail: "Confirmation email already sent — check your inbox (and spam)." };
  const c = CONFIRM[contact.language] ?? CONFIRM.en;
  const url = `${appUrl(origin)}/api/reminders/confirm?t=${encodeURIComponent(confirmToken(contact.email))}`;
  const first = contact.name.split(" ")[0] || "";
  const rtl = contact.language === "ur" || contact.language === "pa";
  const html = `<!doctype html><html><body style="margin:0;background:#f1f3f8;font-family:Arial,Helvetica,sans-serif;color:#000"><div style="max-width:520px;margin:0 auto;padding:24px"><div style="background:#fff;border:1px solid #e2e2e2;border-radius:14px;padding:24px" dir="${rtl ? "rtl" : "ltr"}"><p style="font-size:16px;margin:0 0 18px">${esc(c.body(first))}</p><a href="${esc(url)}" style="display:inline-block;background:#000;color:#fff;text-decoration:none;padding:12px 20px;border-radius:10px;font-weight:bold">${esc(c.button)}</a><p style="font-size:12px;color:#7d8499;margin:18px 0 0">${esc(c.ignore)}</p></div></div></body></html>`;
  const res = await sendEmail({ to: contact.email, name: contact.name, subject: c.subject, html, text: `${c.body(first)}\n\n${url}\n\n${c.ignore}` }, fetchImpl);
  if (res.status === "sent") {
    await saveContact({ ...contact, confirmSentAt: now.toISOString() });
    return { channel: "email", status: "unconfirmed", detail: "Confirmation email sent — tap the link in it to start email reminders." };
  }
  return res;
}

export interface DigestItem { kind: "deadline" | "new" | "hackathon" | "top"; title: string; org: string; daysLeft: number | null; deadline: string | null; url: string; score: number }
export interface Digest {
  items: DigestItem[]; subject: string; text: string; html: string; line: string; reason: "deadlines" | "new" | "weekly" | "test"; unsubscribeUrl: string;
  /** Deadline thresholds this digest covers, to merge into the contact once it is sent. */
  reminded: Record<string, number>;
}

/** Remind once when a deadline comes within 7 days, again within 3, and again within 1. */
export function threshold(daysLeft: number | null): number | null {
  if (daysLeft === null || daysLeft < 0) return null;
  return daysLeft <= 1 ? 1 : daysLeft <= 3 ? 3 : daysLeft <= 7 ? 7 : null;
}

const COPY: Record<Lang, {
  subject: (n: number, urgent: boolean) => string;
  hi: (name: string) => string;
  deadline: (d: number) => string;
  newItem: string;
  hackathon: string;
  top: string;
  outro: string;
  unsub: string;
}> = {
  en: {
    subject: (n, u) => (u ? `⏰ ${n} deadline${n === 1 ? "" : "s"} coming up — Qadam` : `${n} opportunit${n === 1 ? "y" : "ies"} for you — Qadam`),
    hi: (n) => `Salam ${n}!`, deadline: (d) => (d === 1 ? "closes TOMORROW" : `closes in ${d} days`), newItem: "new match", hackathon: "new hackathon", top: "top match",
    outro: "Open Qadam for your step-by-step plan.", unsub: "Stop these reminders",
  },
  roman: {
    subject: (n, u) => (u ? `⏰ ${n} deadline qareeb — Qadam` : `Aap ke liye ${n} naye mauqay — Qadam`),
    hi: (n) => `Assalam o alaikum ${n}!`, deadline: (d) => (d === 1 ? "KAL band ho raha hai" : `${d} din baqi`), newItem: "naya match", hackathon: "naya hackathon", top: "behtareen match",
    outro: "Qadam kholein, aap ka step-by-step plan tayyar hai.", unsub: "Yeh reminders band karein",
  },
  ur: {
    subject: (n, u) => (u ? `⏰ ${n} ڈیڈ لائن قریب — قدم` : `آپ کے لیے ${n} نئے مواقع — قدم`),
    hi: (n) => `السلام علیکم ${n}!`, deadline: (d) => (d === 1 ? "کل بند ہو رہا ہے" : `${d} دن باقی`), newItem: "نیا میچ", hackathon: "نیا ہیکاتھون", top: "بہترین میچ",
    outro: "قدم کھولیں، آپ کا قدم بہ قدم پلان تیار ہے۔", unsub: "یہ یاد دہانیاں بند کریں",
  },
  pa: {
    subject: (n, u) => (u ? `⏰ ${n} ڈیڈلائن نیڑے — قدم` : `تہاڈے لئی ${n} نویں موقعے — قدم`),
    hi: (n) => `السلام علیکم ${n}!`, deadline: (d) => (d === 1 ? "کل بند ہو رہیا اے" : `${d} دن رہ گئے`), newItem: "نواں میچ", hackathon: "نواں ہیکاتھون", top: "سب توں چنگا میچ",
    outro: "قدم کھولو، تہاڈا پلان تیار اے۔", unsub: "ایہ یاد دہانیاں بند کرو",
  },
};

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

export function buildDigest(input: {
  profile: Profile;
  matches: MatchResult[];
  submittedIds: Set<string>;
  newIds: Set<string>;
  now: Date;
  appUrl: string;
  unsubscribeUrl: string;
  test?: boolean;
  /** What this student was already reminded about. A missed day (cron outage) is caught up, not skipped. */
  reminded?: Record<string, number>;
}): Digest | null {
  const lang: Lang = input.profile.language ?? "en";
  const c = COPY[lang];
  // Reminders only for confirmed fits: never nudge a student toward a listing that may not take them.
  const open = input.matches.filter((m) => m.eligible && m.confirmed && !input.submittedIds.has(m.opportunity.id));
  const toItem = (m: MatchResult, kind: DigestItem["kind"]): DigestItem => ({
    kind, title: m.opportunity.title, org: m.opportunity.org, daysLeft: m.daysLeft, deadline: m.opportunity.deadline,
    url: `${input.appUrl}/opportunity/${encodeURIComponent(m.opportunity.id)}#prepare`, score: m.score,
  });

  const done = input.reminded ?? {};
  const due = open.filter((m) => {
    const t = threshold(m.daysLeft);
    return t !== null && !(done[m.opportunity.id] <= t);
  });
  const reminded = Object.fromEntries(due.map((m) => [m.opportunity.id, threshold(m.daysLeft)!]));
  let items = due.map((m) => toItem(m, "deadline"));
  let reason: Digest["reason"] = "deadlines";
  const fresh = open.filter((m) => input.newIds.has(m.opportunity.id) && m.score >= 55).slice(0, 3);
  items.push(...fresh.map((m) => toItem(m, m.opportunity.type === "hackathon" ? "hackathon" : "new")));
  if (!items.length) {
    const monday = input.now.getUTCDay() === 1;
    if (!monday && !input.test) return null;
    reason = input.test ? "test" : "weekly";
    const soon = open.filter((m) => m.daysLeft !== null && m.daysLeft >= 0 && m.daysLeft <= 30).slice(0, 2).map((m) => toItem(m, "deadline"));
    items = [...soon, ...open.filter((m) => !soon.some((s) => s.title === m.opportunity.title)).slice(0, 3 - soon.length).map((m) => toItem(m, "top"))];
  } else if (!fresh.length) reason = "deadlines";
  else if (items.every((i) => i.kind !== "deadline")) reason = "new";
  if (!items.length) return null;
  items = items.slice(0, 5);

  const label = (i: DigestItem) => (i.kind === "deadline" && i.daysLeft !== null ? c.deadline(i.daysLeft) : i.kind === "hackathon" ? c.hackathon : i.kind === "new" ? c.newItem : c.top);
  const first = input.profile.name.split(" ")[0] || "";
  const urgent = items.some((i) => i.kind === "deadline");
  const subject = c.subject(items.length, urgent);
  const lines = items.map((i) => `• ${i.title} — ${label(i)}${i.deadline ? ` (${i.deadline})` : ""}`);
  const text = [c.hi(first), "", ...lines.map((l, k) => `${l}\n  ${items[k].url}`), "", c.outro, "", `${c.unsub}: ${input.unsubscribeUrl}`].join("\n");
  const rtl = lang === "ur" || lang === "pa";
  const html = `<!doctype html><html><body style="margin:0;background:#f1f3f8;font-family:Arial,Helvetica,sans-serif;color:#000">
<div style="max-width:560px;margin:0 auto;padding:24px">
 <div style="display:flex;align-items:center;gap:10px;margin-bottom:18px"><div style="width:36px;height:36px;border-radius:9px;background:#000;color:#fff;text-align:center;line-height:36px;font-weight:bold">قدم</div><b style="font-size:18px">Qadam</b></div>
 <div style="background:#fff;border:1px solid #e2e2e2;border-radius:14px;padding:22px" dir="${rtl ? "rtl" : "ltr"}">
  <p style="font-size:17px;margin:0 0 14px">${esc(c.hi(first))}</p>
  ${items.map((i) => `<a href="${esc(i.url)}" style="display:block;text-decoration:none;color:#000;border:1px solid #e2e2e2;border-radius:10px;padding:12px 14px;margin-bottom:10px"><div style="font-size:12px;color:${i.kind === "deadline" ? "#b91c1c" : "#6b7287"};font-weight:bold;text-transform:uppercase;letter-spacing:.05em">${esc(label(i))}</div><div style="font-size:15px;font-weight:bold;margin-top:3px" dir="ltr">${esc(i.title)}</div><div style="font-size:13px;color:#6b7287;margin-top:2px" dir="ltr">${esc(i.org)}${i.deadline ? ` · ${esc(i.deadline)}` : ""}</div></a>`).join("")}
  <p style="font-size:14px;color:#262b3a;margin:14px 0 0">${esc(c.outro)}</p>
 </div>
 <p style="font-size:12px;color:#9aa0b2;text-align:center;margin-top:16px"><a href="${esc(input.unsubscribeUrl)}" style="color:#9aa0b2">${esc(c.unsub)}</a></p>
</div></body></html>`;
  const line = `${items.map((i) => `${i.title} — ${label(i)}${i.deadline ? ` (${i.deadline})` : ""}`).join(" • ")} • ${c.outro} ${input.appUrl}/feed`;
  return { items, subject, text, html, line, reason, unsubscribeUrl: input.unsubscribeUrl, reminded };
}

export function appUrl(fallbackOrigin?: string): string {
  const env = process.env.APP_URL?.trim() || (process.env.VERCEL_PROJECT_PRODUCTION_URL ? `https://${process.env.VERCEL_PROJECT_PRODUCTION_URL}` : "");
  return (env || fallbackOrigin || "http://localhost:3000").replace(/\/$/, "");
}

/** Everything a student's digest needs, from storage. */
export async function digestFor(contact: Contact, opts: { now?: Date; origin?: string; test?: boolean; profile?: Profile; opportunities?: Opportunity[] } = {}): Promise<Digest | null> {
  const now = opts.now ?? new Date();
  const profile = opts.profile ?? (await kvGet<{ profile: Profile }>(`profile:${contact.email}`))?.profile;
  if (!profile) return null;
  const opportunities = opts.opportunities ?? (await allOpportunities(OPPORTUNITIES)).opportunities;
  const [queue, discovery] = await Promise.all([readQueue(contact.email), readDiscovery()]);
  const since = now.getTime() - 26 * 3_600_000;
  const newIds = new Set(discovery.items.filter((r) => Date.parse(r.discoveredAt) >= since).map((r) => r.opportunity.id));
  const base = appUrl(opts.origin);
  return buildDigest({
    profile: { ...profile, language: profile.language ?? contact.language },
    matches: rankFeed(profile, opportunities, now),
    submittedIds: new Set(queue.records.filter((r) => isApplied(r.status)).map((r) => r.id)),
    newIds,
    now,
    appUrl: base,
    unsubscribeUrl: `${base}/api/reminders/unsubscribe?t=${encodeURIComponent(unsubscribeToken(contact.email))}`,
    test: opts.test,
    reminded: opts.test ? undefined : contact.reminded,
  });
}

/** RFC 2606 / 6761 domains can never belong to a real person: test accounts are never messaged. */
export function isTestAccount(email: string): boolean {
  return /@([^@]+\.)?(example\.(com|org|net)|test|invalid|localhost|example)$/i.test(email.trim());
}

/** Send one student's digest on every channel they turned on. */
export async function deliver(contact: Contact, digest: Digest, fetchImpl?: typeof fetch): Promise<SendResult[]> {
  const results: SendResult[] = [];
  if (isTestAccount(contact.email)) {
    if (contact.emailOn) results.push({ channel: "email", status: "not_configured", detail: "Test account — not messaged." });
    if (contact.whatsappOn) results.push({ channel: "whatsapp", status: "not_configured", detail: "Test account — not messaged." });
    return results;
  }
  if (contact.emailOn && !contact.emailVerifiedAt) {
    results.push({ channel: "email", status: "unconfirmed", detail: "Waiting for you to confirm your email address." });
  } else if (contact.emailOn) {
    results.push(await sendEmail({ to: contact.email, name: contact.name, subject: digest.subject, html: digest.html, text: digest.text, unsubscribeUrl: digest.unsubscribeUrl }, fetchImpl));
  }
  if (contact.whatsappOn && contact.phone) {
    results.push(await sendWhatsApp({ to: contact.phone, name: contact.name.split(" ")[0] || contact.name, line: digest.line }, fetchImpl));
  }
  return results;
}

/** Daily job: one digest per subscriber per day at most, for every subscriber, a few at a time. */
export async function runReminders(opts: { now?: Date; origin?: string; concurrency?: number; budgetMs?: number } = {}): Promise<{ subscribers: number; sent: number; skipped: number; errors: number; unfinished: number }> {
  const now = opts.now ?? new Date();
  const day = now.toISOString().slice(0, 10);
  const deadline = Date.now() + (opts.budgetMs ?? 240_000);
  const subs = await readSubscribers();
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  let sent = 0, skipped = 0, errors = 0, next = 0;

  async function one(email: string) {
    const contact = await readContact(email);
    if (!contact || isTestAccount(contact.email) || (!contact.emailOn && !contact.whatsappOn) || contact.lastSentAt?.startsWith(day)) {
      skipped += 1;
      return;
    }
    const digest = await digestFor(contact, { now, origin: opts.origin, opportunities }).catch(() => null);
    if (!digest) {
      skipped += 1;
      return;
    }
    const results = await deliver(contact, digest);
    if (results.some((r) => r.status === "sent")) {
      sent += 1;
      // Forget thresholds for listings no longer in the digest's reach (closed or submitted).
      const reminded = Object.fromEntries(Object.entries({ ...contact.reminded, ...digest.reminded }).filter(([id]) => opportunities.some((o) => o.id === id && (!o.deadline || o.deadline >= day))));
      await saveContact({ ...contact, lastSentAt: now.toISOString(), reminded });
    }
    for (const r of results) if (r.status === "error") log.warn("reminders.send_failed", { channel: r.channel, who: who(email), detail: r.detail?.slice(0, 200) });
    if (results.some((r) => r.status === "error")) errors += 1;
  }

  // A pool of workers; stop starting new ones near the time limit. The rest are picked up
  // by the next run, because lastSentAt only changes for those actually sent.
  const workers = Array.from({ length: Math.min(opts.concurrency ?? 8, subs.length) }, async () => {
    while (next < subs.length && Date.now() < deadline) {
      const email = subs[next++];
      await one(email).catch(() => { errors += 1; });
    }
  });
  await Promise.all(workers);
  return { subscribers: subs.length, sent, skipped, errors, unfinished: subs.length - next };
}
