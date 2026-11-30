/**
 * The languages Qadam speaks with students. Detection is a cheap first guess
 * used for the voice, text direction and font; Gemini itself always mirrors
 * whatever the student actually wrote or said.
 */
export type Lang = "en" | "ur" | "roman" | "pa";
export const LANGS: Lang[] = ["en", "roman", "ur", "pa"];

export const LANG_LABEL: Record<Lang, string> = {
  en: "English",
  roman: "Roman Urdu",
  ur: "اردو",
  pa: "پنجابی",
};

export const LANG_NAME: Record<Lang, string> = {
  en: "English",
  roman: "Roman Urdu (Urdu written in English letters)",
  ur: "Urdu in Urdu script",
  pa: "Punjabi (Shahmukhi script, or Roman if the student writes it that way)",
};

const ARABIC = /[؀-ۿݐ-ݿﭐ-﷿ﹰ-﻿]/;
const GURMUKHI = /[਀-੿]/;
const PUNJABI_SHAHMUKHI = /(تسی|تُسی|تہاڈا|تواڈا|ساڈا|کیہ حال|کی حال|اے\b|نئیں|ایتھے|اوتھے|کردا|کردی|مینوں|دسو)/;
const ROMAN_URDU = /\b(hai|hain|hun|hoon|mein|main|mai|nahi|nahin|kya|kyun|kaise|kaisay|aap|ap|apka|mujhe|mujhay|mera|meri|mere|kar|karna|karta|karti|raha|rahi|sakta|sakti|chahiye|chahta|chahti|bhi|tha|thi|ke|ki|ka|ko|se|yaar|bhai|behen|haan|jee|ji|acha|achha|theek|shukriya|parh|parhai|ghar|walay|wale)\b/gi;
const ROMAN_PUNJABI = /\b(tusi|tussi|tuhada|sada|kiddan|ki haal|menu|mainu|nai|karda|kardi|ae|aa|ithe|othe|dasso|changa)\b/gi;

export function detectLang(text: string, fallback: Lang = "en"): Lang {
  const t = text.trim();
  if (!t) return fallback;
  if (GURMUKHI.test(t)) return "pa";
  if (ARABIC.test(t)) return PUNJABI_SHAHMUKHI.test(t) ? "pa" : "ur";
  const words = t.split(/\s+/).length;
  const urdu = (t.match(ROMAN_URDU) ?? []).length;
  const punjabi = (t.match(ROMAN_PUNJABI) ?? []).length;
  if (punjabi >= 2 && punjabi >= urdu / 2) return "pa";
  if (urdu >= 2 || (words <= 4 && urdu >= 1)) return "roman";
  return "en";
}

export const isRtl = (text: string) => ARABIC.test(text);

/** BCP-47 tags to try, best first, for the browser's built-in voice fallback. */
export const VOICE_TAGS: Record<Lang, string[]> = {
  en: ["en-IN", "en-GB", "en-US", "en"],
  roman: ["ur-PK", "ur-IN", "hi-IN", "en-IN"],
  ur: ["ur-PK", "ur-IN", "hi-IN"],
  pa: ["pa-IN", "pa-PK", "ur-PK", "hi-IN"],
};

export const GREETING: Record<Lang, string> = {
  en: "Salam! I'm Qadam. Think of me as your older sibling for scholarships, internships and hackathons. Tell me a little about yourself: what's your name, and what are you studying?",
  roman: "Assalam o alaikum! Main Qadam hoon. Scholarships, internships aur hackathons mein mujhe apna bara bhai ya behan samjhein. Apne baare mein batayein: aap ka naam kya hai aur aap kya parh rahe hain?",
  ur: "السلام علیکم! میں قدم ہوں۔ اسکالرشپس، انٹرنشپس اور ہیکاتھونز میں مجھے اپنا بڑا بھائی یا بہن سمجھیں۔ اپنے بارے میں بتائیں: آپ کا نام کیا ہے اور آپ کیا پڑھ رہے ہیں؟",
  pa: "السلام علیکم! میں قدم آں۔ سکالرشپاں، انٹرنشپاں تے ہیکاتھوناں وچ مینوں اپنا وڈا بھرا یا بھین سمجھو۔ اپنے بارے دسو: تہاڈا ناں کی اے تے تسیں کی پڑھ رہے او؟",
};

/** System-prompt rule shared by every conversational agent. */
export function replyLanguageRule(preferred?: Lang): string {
  return [
    "LANGUAGE: The student may write or speak in English, Urdu (Urdu script), Roman Urdu, Punjabi (Shahmukhi, Gurmukhi or Roman), or any mix.",
    "Always reply in the same language AND script as the student's latest message. Mirror their register: casual if they are casual.",
    preferred ? `If their latest message gives no clear signal, use ${LANG_NAME[preferred]}.` : "",
    "Keep English words students normally use in Pakistan (CGPA, scholarship, deadline, CV, internship) as they are.",
  ].filter(Boolean).join(" ");
}

const INDIC = /[ऀ-෿]/; // Devanagari, Bengali, Gurmukhi, Gujarati, … — never right in Urdu/Shahmukhi/Roman replies
const ARABIC_SCRIPT = /[؀-ۿ]/;

/** True when a reply slipped letters from a script the student isn't using. */
export function hasForeignScript(text: string, lang: Lang): boolean {
  if (lang === "pa" && GURMUKHI.test(text) && !ARABIC.test(text)) return false; // Gurmukhi Punjabi
  if (INDIC.test(text)) return true;
  if ((lang === "en" || lang === "roman") && ARABIC_SCRIPT.test(text)) return true;
  return false;
}
