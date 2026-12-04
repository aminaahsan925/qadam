import { createHmac, timingSafeEqual } from "node:crypto";
import type { TrustCheck, TrustVerdict } from "./verify.ts";
import type { Lang } from "./language.ts";

/** One incoming WhatsApp message, as Qadam needs it. */
export interface IncomingMessage {
  id: string;
  from: string;
  name?: string;
  text: string;
  imageId?: string;
}

/** Meta signs every webhook body with the app secret (X-Hub-Signature-256). Fails closed. */
export function validSignature(rawBody: string, header: string | null, appSecret: string | undefined): boolean {
  if (!appSecret || !header?.startsWith("sha256=")) return false;
  const want = Buffer.from(createHmac("sha256", appSecret).update(rawBody).digest("hex"));
  const got = Buffer.from(header.slice(7));
  return want.length === got.length && timingSafeEqual(want, got);
}

/** Pulls the text and image messages out of a WhatsApp Cloud API webhook body. Status updates are ignored. */
export function parseWebhook(body: unknown): IncomingMessage[] {
  const out: IncomingMessage[] = [];
  const entries = (body as { entry?: unknown[] })?.entry;
  if (!Array.isArray(entries)) return out;
  for (const entry of entries) {
    for (const change of (entry as { changes?: unknown[] })?.changes ?? []) {
      const value = (change as { value?: { messages?: unknown[]; contacts?: { wa_id?: string; profile?: { name?: string } }[] } })?.value;
      for (const raw of value?.messages ?? []) {
        const m = raw as { id?: string; from?: string; type?: string; text?: { body?: string }; image?: { id?: string; caption?: string } };
        if (!m.id || !m.from) continue;
        const name = value?.contacts?.find((c) => c.wa_id === m.from)?.profile?.name;
        if (m.type === "text" && m.text?.body) out.push({ id: m.id, from: m.from, name, text: m.text.body.slice(0, 4000) });
        else if (m.type === "image" && m.image?.id) out.push({ id: m.id, from: m.from, name, text: (m.image.caption ?? "").slice(0, 4000), imageId: m.image.id });
      }
    }
  }
  return out;
}

/** Short hellos get the intro; anything with a link, a screenshot or a real post gets checked. */
export function wantsCheck(m: IncomingMessage): boolean {
  return Boolean(m.imageId) || /https?:\/\/|www\./i.test(m.text) || m.text.trim().length >= 40;
}

const LABEL: Record<TrustVerdict, { icon: string; en: string; roman: string; ur: string }> = {
  verified: { icon: "✅", en: "Verified", roman: "Tasdeeq shuda", ur: "تصدیق شدہ" },
  likely_real: { icon: "🟢", en: "Looks real", roman: "Asli lagta hai", ur: "اصلی لگتا ہے" },
  unverified: { icon: "🟡", en: "Couldn't verify", roman: "Tasdeeq nahi ho saki", ur: "تصدیق نہیں ہو سکی" },
  suspicious: { icon: "🟠", en: "Suspicious", roman: "Mashkook", ur: "مشکوک" },
  fake: { icon: "🔴", en: "Likely a scam", roman: "Ghaliban fraud", ur: "غالباً فراڈ" },
};

const pick = <T extends { en: string; roman: string; ur: string }>(t: T, lang: Lang) => (lang === "ur" ? t.ur : lang === "roman" ? t.roman : t.en);

const TEXT = {
  intro: {
    en: "Assalam o alaikum! I'm Qadam 👣\n\nForward me any scholarship, internship or job post (text, link or screenshot) and I'll check if it's real before you pay or share anything.",
    roman: "Assalam o alaikum! Main Qadam hoon 👣\n\nKoi bhi scholarship, internship ya job ki post (text, link ya screenshot) mujhe forward karein, main check karunga ke asli hai ya fraud — paise ya CNIC dene se pehle.",
    ur: "السلام علیکم! میں قدم ہوں 👣\n\nکوئی بھی اسکالرشپ، انٹرنشپ یا نوکری کی پوسٹ (متن، لنک یا اسکرین شاٹ) مجھے فارورڈ کریں، میں بتاؤں گا کہ یہ اصلی ہے یا فراڈ۔",
  },
  checking: { en: "🔎 Checking this post. Give me about 30 seconds…", roman: "🔎 Is post ko check kar raha hoon. Taqreeban 30 second…", ur: "🔎 یہ پوسٹ چیک کر رہا ہوں۔ تقریباً 30 سیکنڈ…" },
  never: { en: "Never pay a fee or send your CNIC to get a scholarship.", roman: "Scholarship ke liye kabhi fee na dein aur CNIC na bhejein.", ur: "اسکالرشپ کے لیے کبھی فیس نہ دیں اور شناختی کارڈ نہ بھیجیں۔" },
  official: { en: "Official page", roman: "Official page", ur: "سرکاری صفحہ" },
  more: { en: "Find opportunities you qualify for", roman: "Apne liye opportunities dhoondein", ur: "اپنے لیے مواقع تلاش کریں" },
  busy: { en: "Sorry, I couldn't finish the check right now. Please try again in a minute.", roman: "Maazrat, abhi check mukammal nahi ho saka. Ek minute baad dobara bhejein.", ur: "معذرت، ابھی چیک مکمل نہیں ہو سکا۔ ایک منٹ بعد دوبارہ بھیجیں۔" },
  notOpp: { en: "This doesn't look like a scholarship or job post. Forward me the post itself, its link or a screenshot.", roman: "Ye scholarship ya job ki post nahi lagti. Post khud, us ka link ya screenshot bhejein.", ur: "یہ اسکالرشپ یا نوکری کی پوسٹ نہیں لگتی۔ پوسٹ، اس کا لنک یا اسکرین شاٹ بھیجیں۔" },
  slow: { en: "You've sent a lot of posts. Please wait a few minutes and try again.", roman: "Aap ne bohat posts bheji hain. Thori dair baad dobara koshish karein.", ur: "آپ نے بہت پوسٹس بھیجی ہیں۔ تھوڑی دیر بعد دوبارہ کوشش کریں۔" },
};

export const say = (key: keyof typeof TEXT, lang: Lang): string => pick(TEXT[key], lang);

/** The WhatsApp reply for one finished fact-check. */
export function formatVerdict(title: string, check: TrustCheck, lang: Lang, appUrl: string): string {
  const l = LABEL[check.verdict];
  const bad = check.signals.filter((s) => s.kind === "bad").slice(0, 3);
  const good = check.signals.filter((s) => s.kind === "good").slice(0, 2);
  const lines = [`${l.icon} *${pick(l, lang)}* · ${check.score}/100`, `_${title}_`, "", check.summary.trim()];
  const shown = check.verdict === "fake" || check.verdict === "suspicious" ? bad : [...good, ...bad].slice(0, 3);
  if (shown.length) lines.push("", ...shown.map((s) => `${s.kind === "bad" ? "⚠️" : "✔️"} ${s.text}`));
  if (check.officialUrl && (check.verdict === "verified" || check.verdict === "likely_real")) lines.push("", `${say("official", lang)}: ${check.officialUrl}`);
  if (check.verdict !== "verified") lines.push("", `🛡️ ${say("never", lang)}`);
  lines.push("", `👣 ${say("more", lang)}: ${appUrl}`);
  return lines.join("\n").slice(0, 3900);
}
