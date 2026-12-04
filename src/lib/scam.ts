import type { Lang } from "./language.ts";

/**
 * Red flags in a shared post. Real scholarships don't charge to apply, don't take money
 * through JazzCash or Easypaisa, don't guarantee selection, and publish on an official
 * site rather than a WhatsApp number behind a short link. Deterministic, so the warning
 * shows even when Gemini is down.
 */
export interface Risk {
  level: "low" | "medium" | "high";
  flags: string[];
}

type Rule = { weight: "high" | "medium"; flag: string; test: (t: string) => boolean };

const FEE = /\b(registration|processing|application|admission|form|security|verification|service|visa processing|enrol?ment)\s+(fee|charges?)\b|\b(pay|deposit|send|transfer)\s+(rs\.?|pkr|\$|usd|£|€)?\s?\d|\bfee\s+of\s+(rs\.?|pkr|\$|usd)\s?\d/i;
const NO_FEE = /\b(no|free of|without( any)?|zero|waived?)\s+(application\s+|registration\s+)?(fee|charges?)\b|\bfee\s+waiver\b|\bfree to apply\b/i;
const MONEY_APP = /\b(jazz\s?cash|easy\s?paisa|sadapay|nayapay|western union|moneygram|iban|account (no|number|title)|bank transfer)\b/i;
const GUARANTEE = /\b(100\s?%|guaranteed?|sure[- ]?shot|confirmed)\s+(selection|admission|visa|scholarship|placement|job)\b|\bselection (is )?guaranteed\b|\bno (ielts|interview) required,? guaranteed\b/i;
const SHORT_LINK = /\b(bit\.ly|tinyurl\.com|cutt\.ly|rb\.gy|t\.ly|is\.gd|goo\.gl|shorturl\.at|tiny\.cc|ow\.ly|s\.id)\//i;
const WHATSAPP_ONLY = /\b(wa\.me\/|chat\.whatsapp\.com|whats\s?app\s*(us|me|at|on|no\.?|number)?\s*:?\s*(\+?92|0)3\d{2}[\s-]?\d{7})/i;
const DOCS_BY_DM = /\b(send|share|whatsapp|inbox|dm)\b[^.\n]{0,40}\b(cnic|passport|bank details|card number|otp|pin)\b/i;
const AGENT = /\b(our|through (our|an?)) (consultant|agent|agency|representative)s?\b[^.\n]{0,60}\b(apply|process|submit)/i;
const RUSH = /\b(only|last) (\d{1,2} )?(hours?|today)\b|\bwithin 24 hours\b|\bfew seats left\b/i;

/** A fee mention counts unless the words around it say there is no fee ("no application fee"). */
function asksForFee(t: string): boolean {
  const re = new RegExp(FEE.source, "gi");
  for (let m = re.exec(t); m; m = re.exec(t)) {
    if (!NO_FEE.test(t.slice(Math.max(0, m.index - 30), m.index + m[0].length + 10))) return true;
  }
  return false;
}

const RULES: Rule[] = [
  { weight: "high", flag: "Asks for a fee or payment to apply", test: asksForFee },
  { weight: "high", flag: "Asks for money through JazzCash, Easypaisa or a bank account", test: (t) => MONEY_APP.test(t) },
  { weight: "high", flag: "Asks you to send your CNIC, passport or bank details by message", test: (t) => DOCS_BY_DM.test(t) },
  { weight: "medium", flag: "Promises guaranteed selection", test: (t) => GUARANTEE.test(t) },
  { weight: "medium", flag: "Uses a short link that hides where it goes", test: (t) => SHORT_LINK.test(t) },
  { weight: "medium", flag: "The only contact is a WhatsApp number", test: (t) => WHATSAPP_ONLY.test(t) && !/https?:\/\/(?!wa\.me|chat\.whatsapp)[\w.-]+\.\w{2,}/i.test(t) },
  { weight: "medium", flag: "Applies through an agent or consultant instead of the official site", test: (t) => AGENT.test(t) },
  { weight: "medium", flag: "Pushes you to decide within hours", test: (t) => RUSH.test(t) },
];

export function scamRisk(text: string, extraFlags: string[] = []): Risk {
  const hits = RULES.filter((r) => r.test(text));
  const flags = [...hits.map((r) => r.flag), ...extraFlags.map((f) => f.trim()).filter(Boolean).slice(0, 3)];
  const highs = hits.filter((r) => r.weight === "high").length;
  const mediums = flags.length - highs;
  const level: Risk["level"] = highs > 0 || mediums >= 2 ? "high" : mediums === 1 ? "medium" : "low";
  return { level, flags: [...new Set(flags)] };
}

export const RISK_WARNING: Record<Lang, Record<"medium" | "high", string>> = {
  en: {
    high: "Careful: this post looks like a scam. Real scholarships never ask you to pay to apply or to send money by JazzCash or Easypaisa. Only apply on the official website.",
    medium: "Be careful with this post. Check it on the organisation's official website before you send anything.",
  },
  roman: {
    high: "Hoshiyar: yeh post scam lagti hai. Asli scholarship kabhi apply karne ke paise nahi maangti, na JazzCash ya Easypaisa par paise mangwati hai. Sirf official website par apply karein.",
    medium: "Is post se mohtaat rahein. Kuch bhejne se pehle organisation ki official website par check karein.",
  },
  ur: {
    high: "ہوشیار: یہ پوسٹ فراڈ لگتی ہے۔ اصل اسکالرشپ کبھی اپلائی کرنے کے پیسے نہیں مانگتی، نہ جاز کیش یا ایزی پیسہ پر رقم منگواتی ہے۔ صرف آفیشل ویب سائٹ پر اپلائی کریں۔",
    medium: "اس پوسٹ سے محتاط رہیں۔ کچھ بھیجنے سے پہلے ادارے کی آفیشل ویب سائٹ پر تصدیق کریں۔",
  },
  pa: {
    high: "خبردار: ایہ پوسٹ فراڈ لگدی اے۔ اصلی اسکالرشپ کدی اپلائی کرن دے پیسے نئیں منگدی، نہ جاز کیش یا ایزی پیسہ تے رقم منگواندی اے۔ صرف آفیشل ویب سائٹ تے اپلائی کرو۔",
    medium: "ایس پوسٹ توں بچ کے رہو۔ کجھ گھلن توں پہلاں ادارے دی آفیشل ویب سائٹ تے تصدیق کرو۔",
  },
};
