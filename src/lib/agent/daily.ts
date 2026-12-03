import type { Opportunity, Profile } from "../types.ts";
import { kvGet, kvSet } from "../kv.ts";
import { rankFeed } from "../matcher.ts";
import { makePlan } from "../prepare.ts";
import { readQueue } from "../autoapply.ts";
import { readDiscovery } from "../discovery.ts";
import { readContact, saveContact, isTestAccount, appUrl } from "../reminders.ts";
import { sendEmail, sendWhatsApp, type SendResult } from "../notify.ts";
import { geminiKey, geminiGenerate } from "../gemini.ts";
import { replyLanguageRule, LANG_NAME, hasForeignScript, type Lang } from "../language.ts";
import { readMemory, writeMemory, type AgentAction } from "./memory.ts";

/**
 * The agent working on its own. Once a day (and when a student opens Qadam
 * after a day away) it looks at each student's situation and acts:
 *
 *   - new opportunities that fit well  → fact-checked by the rules, a full plan prepared
 *   - prepared but not submitted, deadline in ≤ 5 days → a nudge
 *   - then ONE message in the student's language saying what it did
 *     (email/WhatsApp, only if they opted in), and a log on their feed.
 */

const STUDENTS = "students";
const NEW_FIT = 60;
const MAX_NEW = 2;

export async function registerStudent(email: string): Promise<void> {
  const list = (await kvGet<string[]>(STUDENTS, { fresh: true })) ?? [];
  if (!list.includes(email.toLowerCase())) await kvSet(STUDENTS, [...list, email.toLowerCase()].slice(-5000));
}

export interface DailyResult { email: string; acted: AgentAction[]; message: string | null; sent: SendResult[]; skipped?: string }

const COPY: Record<Lang, { found: (t: string) => string; plan: string; nudge: (t: string, d: number) => string; hi: (n: string) => string; open: string; subject: (n: number) => string }> = {
  en: { found: (t) => `found “${t}”, which fits you`, plan: "and prepared your step-by-step plan", nudge: (t, d) => `“${t}” closes in ${d} day${d === 1 ? "" : "s"}. Have you submitted it?`, hi: (n) => `Salam ${n}!`, open: "Open Qadam to see everything.", subject: (n) => `Qadam did ${n} thing${n === 1 ? "" : "s"} for you today` },
  roman: { found: (t) => `“${t}” mila jo aap ke liye fit hai`, plan: "aur aap ka step-by-step plan tayyar kar diya", nudge: (t, d) => `“${t}” ${d} din mein band ho raha hai. Kya aap ne submit kar diya?`, hi: (n) => `Assalam o alaikum ${n}!`, open: "Sab kuch dekhne ke liye Qadam kholein.", subject: (n) => `Qadam ne aaj aap ke liye ${n} kaam kiye` },
  ur: { found: (t) => `“${t}” ملا جو آپ کے لیے موزوں ہے`, plan: "اور آپ کا قدم بہ قدم پلان تیار کر دیا", nudge: (t, d) => `“${t}” ${d} دن میں بند ہو رہا ہے۔ کیا آپ نے جمع کروا دیا؟`, hi: (n) => `السلام علیکم ${n}!`, open: "سب کچھ دیکھنے کے لیے قدم کھولیں۔", subject: (n) => `قدم نے آج آپ کے لیے ${n} کام کیے` },
  pa: { found: (t) => `“${t}” لبھیا جو تہاڈے لئی ٹھیک اے`, plan: "تے تہاڈا پلان تیار کر دتا", nudge: (t, d) => `“${t}” ${d} دن وچ بند ہو رہیا اے۔ کی تسیں جمع کروا دتا؟`, hi: (n) => `السلام علیکم ${n}!`, open: "سب کجھ ویکھن لئی قدم کھولو۔", subject: (n) => `قدم نے اج تہاڈے لئی ${n} کم کیتے` },
};

function templateMessage(profile: Profile, lang: Lang, found: Opportunity[], nudges: { opp: { title: string }; days: number }[]): string {
  const c = COPY[lang];
  const lines = [c.hi(profile.name.split(" ")[0] || "")];
  for (const o of found) lines.push(`• ${c.found(o.title)} ${c.plan}.`);
  for (const n of nudges) lines.push(`• ${c.nudge(n.opp.title, n.days)}`);
  lines.push(c.open);
  return lines.join("\n");
}

async function writeMessage(profile: Profile, lang: Lang, found: Opportunity[], nudges: { opp: { title: string }; days: number }[]): Promise<string> {
  const fallback = templateMessage(profile, lang, found, nudges);
  if (!geminiKey()) return fallback;
  try {
    const { text } = await geminiGenerate({
      system: `You are Qadam, an opportunity agent that works for a Pakistani student while they're away. Write a short WhatsApp-style update (max 70 words, no markdown, no links) telling them what you did today and the one thing they should do next. ${replyLanguageRule(lang)} Write in ${LANG_NAME[lang]}. Use only the facts given.`,
      prompt: JSON.stringify({ student: profile.name.split(" ")[0], newMatchesYouPreparedPlansFor: found.map((o) => ({ title: o.title, deadline: o.deadline, funding: o.amount })), deadlinesClosingNotSubmitted: nudges.map((n) => ({ title: n.opp.title, daysLeft: n.days })) }),
      temperature: 0.5,
      maxOutputTokens: 220,
      tier: "fast",
      timeoutMs: 15_000,
    });
    return text && !hasForeignScript(text, lang) ? text.trim() : fallback;
  } catch {
    return fallback;
  }
}

/** One student's daily run. `send: false` acts and logs but doesn't message (used when the student is in the app). */
export async function runDailyAgent(email: string, opts: { now?: Date; opportunities: Opportunity[]; send?: boolean; origin?: string; profile?: Profile }): Promise<DailyResult> {
  const now = opts.now ?? new Date();
  const profile = opts.profile ?? (await kvGet<{ profile: Profile }>(`profile:${email.toLowerCase()}`))?.profile;
  if (!profile) return { email, acted: [], message: null, sent: [], skipped: "no profile" };
  const lang: Lang = profile.language ?? "en";
  const memory = await readMemory(email);
  const iso = now.toISOString();

  const [queue, discovery] = await Promise.all([readQueue(email), readDiscovery()]);
  const submitted = new Set(queue.records.filter((r) => r.status === "submitted" || r.status === "snoozed").map((r) => r.id));
  const recent = new Set(discovery.items.filter((r) => Date.parse(r.discoveredAt) >= now.getTime() - 3 * 86_400_000).map((r) => r.opportunity.id));
  const feed = rankFeed(profile, opts.opportunities, now).filter((m) => m.eligible && !submitted.has(m.opportunity.id));

  // New, strong, still-open matches the agent hasn't acted on yet. Live ones need to be recent; curated ones just unseen.
  const fresh = feed
    .filter((m) => m.score >= NEW_FIT && !memory.notified[`new:${m.opportunity.id}`] && (m.daysLeft === null || m.daysLeft >= 7) && (m.opportunity.verified !== "live" || recent.has(m.opportunity.id)))
    .slice(0, MAX_NEW);
  const acted: AgentAction[] = [];
  const found: Opportunity[] = [];
  for (const m of fresh) {
    try {
      await makePlan(profile, m.opportunity, { owner: email, now });
      found.push(m.opportunity);
      acted.push({ at: iso, kind: "found", text: `Found “${m.opportunity.title}” (fit ${m.score}) and prepared a ${m.daysLeft ?? "no"}-day plan`, oppId: m.opportunity.id, by: "daily" });
    } catch {}
    memory.notified[`new:${m.opportunity.id}`] = iso;
  }

  // Deadlines closing on applications the student started but hasn't submitted.
  const nudges = feed
    .filter((m) => queue.records.some((r) => r.id === m.opportunity.id && r.status === "prepared") && m.daysLeft !== null && m.daysLeft >= 0 && m.daysLeft <= 5)
    .filter((m) => !memory.notified[`nudge:${m.opportunity.id}:${m.daysLeft! <= 2 ? "2" : "5"}`])
    .slice(0, 2)
    .map((m) => ({ opp: m.opportunity, days: m.daysLeft! }));
  for (const n of nudges) {
    memory.notified[`nudge:${n.opp.id}:${n.days <= 2 ? "2" : "5"}`] = iso;
    acted.push({ at: iso, kind: "nudge", text: `Reminded you “${n.opp.title}” closes in ${n.days} day${n.days === 1 ? "" : "s"}`, oppId: n.opp.id, by: "daily" });
  }

  memory.lastDailyAt = iso;
  memory.actions.push(...acted);
  await writeMemory(email, memory);
  if (!acted.length) return { email, acted, message: null, sent: [] };

  const message = await writeMessage(profile, lang, found, nudges);
  const sent: SendResult[] = [];
  if (opts.send !== false && !isTestAccount(email)) {
    const contact = await readContact(email);
    if (contact && !contact.lastSentAt?.startsWith(iso.slice(0, 10))) {
      const base = appUrl(opts.origin);
      if (contact.emailOn && contact.emailVerifiedAt) {
        const html = `<!doctype html><html><body style="margin:0;background:#f5f5f5;font-family:Arial,Helvetica,sans-serif;color:#000"><div style="max-width:540px;margin:0 auto;padding:24px"><div style="background:#fff;border:1px solid #e2e2e2;border-radius:14px;padding:22px" dir="${lang === "ur" || lang === "pa" ? "rtl" : "ltr"}"><p style="font-size:15px;line-height:1.6;white-space:pre-wrap;margin:0 0 16px">${message.replace(/[&<>"]/g, (ch) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[ch]!)}</p><a href="${base}/feed" style="display:inline-block;background:#000;color:#fff;text-decoration:none;padding:11px 18px;border-radius:10px;font-weight:bold">Open Qadam</a></div></div></body></html>`;
        sent.push(await sendEmail({ to: email, name: contact.name, subject: COPY[lang].subject(acted.length), html, text: `${message}\n\n${base}/feed` }));
      }
      if (contact.whatsappOn && contact.phone) sent.push(await sendWhatsApp({ to: contact.phone, name: contact.name.split(" ")[0] || contact.name, line: `${message.replace(/^.*?!\s*/, "")} ${base}/feed` }));
      if (sent.some((r) => r.status === "sent")) await saveContact({ ...contact, lastSentAt: iso });
    }
  }
  return { email, acted, message, sent };
}

/** The cron job: every registered student, at most once a day each. */
export async function runDailyAgents(opts: { now?: Date; opportunities: Opportunity[]; origin?: string; limit?: number }): Promise<{ students: number; acted: number; messaged: number }> {
  const now = opts.now ?? new Date();
  const day = now.toISOString().slice(0, 10);
  const students = ((await kvGet<string[]>(STUDENTS, { fresh: true })) ?? []).slice(-(opts.limit ?? 200));
  let acted = 0, messaged = 0;
  for (const email of students) {
    const mem = await readMemory(email);
    if (mem.lastDailyAt?.startsWith(day)) continue;
    const r = await runDailyAgent(email, { now, opportunities: opts.opportunities, origin: opts.origin }).catch(() => null);
    if (r?.acted.length) acted += 1;
    if (r?.sent.some((s) => s.status === "sent")) messaged += 1;
  }
  return { students: students.length, acted, messaged };
}
