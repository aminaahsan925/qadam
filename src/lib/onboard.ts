import type { Level, Profile } from "./types.ts";
import { geminiJson, type Part } from "./gemini.ts";
import { optionalDetails } from "./details.ts";
import { detectLang, replyLanguageRule, hasForeignScript, type Lang } from "./language.ts";

/**
 * Conversational onboarding. Each turn, Gemini hears (audio) or reads (text)
 * the student, pulls out profile facts, and replies like a caring older
 * sibling in the student's own language. The server sanitises every value
 * and decides "done" from rules, never from the model alone.
 */

export const REQUIRED = ["name", "level", "field", "cgpa", "gradYear", "city", "skills", "goals"] as const;
export type Field = (typeof REQUIRED)[number] | "achievements" | "financialNeed" | "country" | "experienceYears";

export interface Turn {
  role: "student" | "qadam";
  text: string;
}

export interface TurnResult {
  transcript: string;
  reply: string;
  language: Lang;
  profile: Partial<Profile>;
  missing: string[];
  done: boolean;
  model?: string;
}

const PROFILE_SCHEMA = {
  type: "object",
  properties: {
    name: { type: "string" },
    level: { type: "string", enum: ["bachelor", "master", "phd"] },
    field: { type: "string" },
    cgpa: { type: "number" },
    gradYear: { type: "integer" },
    city: { type: "string" },
    country: { type: "string" },
    skills: { type: "array", items: { type: "string" } },
    achievements: { type: "string" },
    goals: { type: "string" },
    financialNeed: { type: "boolean" },
    experienceYears: { type: "number" },
    birthYear: { type: "integer", description: "Only if the student says it (or their age)." },
    gender: { type: "string", enum: ["female", "male", "other"], description: "Only if the student states it. Never infer it from a name." },
    domicile: { type: "string", description: "Province of domicile, only if they say it differs from their city's." },
  },
};

const TURN_SCHEMA = {
  type: "object",
  properties: {
    transcript: { type: "string", description: "What the student just said, verbatim, in the script they used. For typed input, repeat what they typed." },
    language: { type: "string", enum: ["en", "ur", "roman", "pa"] },
    profile: PROFILE_SCHEMA,
    reply: { type: "string" },
  },
  required: ["transcript", "language", "profile", "reply"],
};

/** Talk about money/fees in English, Roman Urdu, Urdu or Punjabi. */
const MONEY_TALK = /\b(fees?|afford|money|financial|financially|income|salary|loan|scholarship money|paise|paisay|paisa|kharcha|kharch|tankhwah|tankha|garib|ghareeb|mehngi|mushkil|need[- ]based)\b|فیس|پیسے|پیسہ|خرچ|تنخواہ|مالی|غریب|مشکل|اوکھا|اوکھی/i;

const GOAL_TALK = /\b(masters?|master'?s|ms|mphil|phd|bachelors?|internships?|scholarships?|fellowships?|hackathons?|job|career|abroad|study in|padhna|parhna)\b|ماسٹرز|اسکالرشپ|انٹرنشپ|نوکری|باہر/i;
const WANT = /\b(want|wanna|plan|planning|hope|dream|goal|aim|chahta|chahti|chahte|chahiye|karna|krna|irada|khwab)\b|چاہتا|چاہتی|چاہتے|خواب|ارادہ/i;
const MONEY = /\b(fees?|afford|money|paise|paisay|paisa|kharcha|kharch|tankhwah|tankha|income|salary|loan)\b|فیس|پیسے|پیسہ|خرچ|تنخواہ|آمدنی/i;
const HARD = /\b(mushkil|muskil|kam|hard|difficult|tight|can'?t|cannot|nahi|nahin|garib|ghareeb|struggle|struggling)\b|مشکل|کم|نہیں|غریب|اوکھا|اوکھی/i;
const EASY = /\b(no problem|not a problem|koi masla nahi|can afford|afford kar sakt|don'?t need|zaroorat nahi)\b/i;

/** "Germany mein AI ka masters karna chahti hoon" → that sentence, as the goal. */
export function goalFrom(text: string): string | undefined {
  const sentence = text.split(/(?<=[.!?۔])\s+|\n/).find((x) => GOAL_TALK.test(x) && WANT.test(x));
  return sentence ? sentence.trim().replace(/[.۔]$/, "").slice(0, 200) : undefined;
}

/** "abu ki tankhwah kam hai, fees bohat mushkil hai" → true. Only clear statements count. */
export function needFrom(text: string): boolean | undefined {
  const sentences = text.split(/(?<=[.!?۔])\s+|\n/).filter((x) => MONEY.test(x));
  if (sentences.some((x) => EASY.test(x))) return false;
  if (sentences.some((x) => HARD.test(x))) return true;
  return undefined;
}

const PERSONA = `You are Qadam (قدم, "step"), a warm, wise counsellor for Pakistani students — like a caring older sibling who has been through scholarship and internship applications. Many students you talk to are first-generation, from small cities, worried about money or family expectations, or unsure their English is good enough. Make them feel heard and capable. Be genuine and specific, never preachy, never over-the-top, never promise outcomes.`;

function sanitizeLevel(v: unknown): Level | undefined {
  const s = String(v ?? "").toLowerCase();
  if (/ph\.?d|doctor/.test(s)) return "phd";
  if (/master|ms\b|msc|mphil|mba/.test(s)) return "master";
  if (/bachelor|bs\b|bsc|ba\b|undergrad|bachelor/.test(s)) return "bachelor";
  return undefined;
}

function sanitizeCgpa(v: unknown): number | undefined {
  const n = typeof v === "number" ? v : Number(String(v ?? "").replace(",", ".").match(/\d+(\.\d+)?/)?.[0]);
  if (!Number.isFinite(n) || n <= 0) return undefined;
  if (n <= 4) return Math.round(n * 100) / 100;
  if (n <= 100) return Math.round(Math.min(4, n / 25) * 100) / 100; // percentage
  return undefined;
}

const str = (v: unknown, max: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, max) : undefined);

/** Keep only well-formed values; anything doubtful is dropped, not guessed. */
export function sanitizePatch(raw: unknown): Partial<Profile> {
  const r = (raw ?? {}) as Record<string, unknown>;
  const out: Partial<Profile> = {};
  const name = str(r.name, 80);
  if (name) out.name = name;
  const level = sanitizeLevel(r.level);
  if (level) out.level = level;
  const field = str(r.field, 80);
  if (field) out.field = field;
  const cgpa = sanitizeCgpa(r.cgpa);
  if (cgpa !== undefined) out.cgpa = cgpa;
  const year = Number(r.gradYear);
  if (Number.isInteger(year) && year >= 2000 && year <= 2040) out.gradYear = year;
  const city = str(r.city, 60);
  if (city) out.city = city;
  const country = str(r.country, 60);
  if (country) out.country = country;
  if (Array.isArray(r.skills)) {
    const skills = r.skills.map((s) => String(s).trim().toLowerCase().slice(0, 40)).filter(Boolean).slice(0, 25);
    if (skills.length) out.skills = skills;
  }
  const ach = str(r.achievements, 800);
  if (ach) out.achievements = ach;
  const goals = str(r.goals, 800);
  if (goals) out.goals = goals;
  if (typeof r.financialNeed === "boolean") out.financialNeed = r.financialNeed;
  const exp = Number(r.experienceYears);
  if (Number.isFinite(exp) && exp >= 0 && exp <= 50 && r.experienceYears !== undefined && r.experienceYears !== null) out.experienceYears = exp;
  Object.assign(out, optionalDetails({ birthYear: r.birthYear, gender: r.gender, domicile: r.domicile }));
  return out;
}

/** New facts win; skills accumulate. */
export function mergeProfile(cur: Partial<Profile>, patch: Partial<Profile>): Partial<Profile> {
  const skills = [...new Set([...(cur.skills ?? []), ...(patch.skills ?? [])])].slice(0, 25);
  return { ...cur, ...patch, ...(skills.length ? { skills } : {}) };
}

export function missingFields(p: Partial<Profile>): string[] {
  const miss: string[] = REQUIRED.filter((k) => {
    const v = p[k];
    return v === undefined || v === null || v === "" || (Array.isArray(v) && v.length === 0);
  });
  if (p.financialNeed === undefined) miss.push("financialNeed");
  return miss;
}

/** Fill the defaults a saved profile needs once the conversation is complete. */
export function finalizeProfile(p: Partial<Profile>, language: Lang): Profile {
  return {
    name: p.name ?? "Student",
    level: p.level ?? "bachelor",
    field: p.field ?? "Computer Science",
    cgpa: p.cgpa ?? 3,
    gradYear: p.gradYear ?? new Date().getFullYear() + 1,
    city: p.city ?? "",
    country: p.country ?? "Pakistan",
    skills: p.skills ?? [],
    languages: ["English", "Urdu", ...(language === "pa" ? ["Punjabi"] : [])],
    achievements: p.achievements ?? "",
    experienceYears: p.experienceYears ?? 0,
    financialNeed: p.financialNeed ?? false,
    goals: p.goals ?? "",
    language,
    ...optionalDetails({ birthYear: p.birthYear, gender: p.gender, domicile: p.domicile }),
  };
}

const FIELD_HINT: Record<string, string> = {
  name: "their name",
  level: "whether they are in a bachelor's, master's or PhD (current or completed)",
  field: "their field of study",
  cgpa: "their CGPA out of 4 (if they give a percentage, that's fine; if they don't know, an estimate)",
  gradYear: "their graduation year",
  city: "which city they live in",
  skills: "skills or tools they actually use",
  goals: "what they want in the next 1–2 years (a scholarship abroad, an internship, a hackathon win, a job…)",
  financialNeed: "gently, whether paying fees would be hard for their family (this unlocks need-based scholarships)",
};

function instructions(profile: Partial<Profile>, preferred: Lang): string {
  const missing = missingFields(profile);
  return [
    PERSONA,
    replyLanguageRule(preferred),
    "TASK: You are onboarding the student. Extract every profile fact they state into `profile` (write profile VALUES in English/Latin script, e.g. field 'Computer Science', city 'Multan'; convert spoken numbers to digits). Only include facts the student actually gave in this turn or earlier; never invent.",
    `Known so far: ${JSON.stringify(profile)}.`,
    missing.length
      ? `Still missing: ${missing.map((m) => FIELD_HINT[m] ?? m).join("; ")}. In \`reply\`: one short, warm sentence reacting to what they said (acknowledge any feeling they shared), then ask for the NEXT missing item only. It will be spoken aloud: keep it under 30 words, the first sentence under 10 words, no lists or symbols.`
      : "Nothing required is missing. In `reply`: a warm 2-sentence summary of who they are and say you're now finding opportunities that fit them.",
    "Also add a one-line achievement to `profile.achievements` if they mention something they built, led, won or volunteered for.",
    "Never ask for CNIC, phone number, address, or passwords.",
  ].join("\n\n");
}

export async function onboardTurn(input: {
  history: Turn[];
  profile: Partial<Profile>;
  language?: Lang;
  text?: string;
  audio?: { format: "wav" | "mp3"; data: string };
  fetchImpl?: typeof fetch;
}): Promise<TurnResult> {
  const preferred = input.language ?? (input.text ? detectLang(input.text) : "en");
  const parts: Part[] = [];
  if (input.audio) parts.push({ text: "The student's voice message:" }, { audio: input.audio });
  if (input.text) parts.push({ text: `The student typed: ${input.text.slice(0, 2000)}` });
  const call = (tier: "fast" | "quality") => geminiJson<{ transcript?: string; language?: Lang; profile?: unknown; reply?: string }>({
    system: instructions(input.profile, preferred),
    messages: input.history.slice(-12).map((t) => ({ role: t.role === "qadam" ? ("assistant" as const) : ("user" as const), content: t.text })),
    parts,
    schema: TURN_SCHEMA,
    temperature: 0.6,
    maxOutputTokens: 700,
    // Conversation needs ~2 s replies; the lite models are fast and handle Urdu/Punjabi well.
    tier,
    timeoutMs: 15_000,
    fetchImpl: input.fetchImpl,
  });
  // A malformed or failed fast answer gets one try on the stronger tier before the student sees an error.
  let { data, model } = await call("fast").catch(() => call("quality"));
  const replyLang = (["en", "ur", "roman", "pa"] as const).find((l) => l === data.language) ?? preferred;
  if (data.reply && hasForeignScript(data.reply, replyLang)) {
    // The fast model occasionally slips letters from another script into Punjabi/Urdu; ask the stronger one.
    ({ data, model } = await call("quality").catch(() => ({ data, model })));
  }
  const transcript = (data.transcript ?? "").trim() || (input.text ?? "");
  const patch = sanitizePatch(data.profile);
  // Fee need is sensitive: accept it only when the student talked about money or answered that question.
  const lastAsk = [...input.history].reverse().find((t) => t.role === "qadam")?.text ?? "";
  if (patch.financialNeed !== undefined && !MONEY_TALK.test(transcript) && !MONEY_TALK.test(lastAsk)) delete patch.financialNeed;
  // Backstop for the clearest fact: "CGPA is 3.2" / "CGPA 3.55" / "85%" said outright.
  if (patch.cgpa === undefined) {
    const said = /\b(?:c?gpa)\b\D{0,12}(\d(?:[.,]\d{1,2})?)|(\d{2})\s?(?:%|percent|fesad|فیصد)/i.exec(transcript);
    const cgpa = said ? sanitizePatch({ cgpa: said[1] ?? said[2] }).cgpa : undefined;
    if (cgpa !== undefined) patch.cgpa = cgpa;
  }
  // Backstops for what a struggling model most often misses, so the student is never asked twice.
  if (patch.goals === undefined && !input.profile.goals) {
    const goal = goalFrom(transcript);
    if (goal) patch.goals = goal;
  }
  if (patch.financialNeed === undefined && input.profile.financialNeed === undefined) {
    const need = needFrom(transcript);
    if (need !== undefined) patch.financialNeed = need;
  }
  const profile = mergeProfile(input.profile, patch);
  const language = (["en", "ur", "roman", "pa"] as const).find((l) => l === data.language) ?? detectLang(transcript, preferred);
  const missing = missingFields(profile);
  return { transcript, reply: (data.reply ?? "").trim(), language, profile, missing, done: missing.length === 0, model };
}

/** Read a CV (PDF or image) into profile facts, then ask for what the CV doesn't say. */
export async function profileFromCv(input: {
  file: { mimeType: string; data: string };
  profile: Partial<Profile>;
  language: Lang;
  fetchImpl?: typeof fetch;
}): Promise<TurnResult> {
  const { data, model } = await geminiJson<{ language?: Lang; profile?: unknown; reply?: string }>({
    system: [
      PERSONA,
      replyLanguageRule(input.language),
      `Reply in ${input.language === "en" ? "English" : input.language === "roman" ? "Roman Urdu" : input.language === "ur" ? "Urdu script" : "Punjabi (Shahmukhi)"}.`,
      "TASK: Read the attached CV. Put every fact it states into `profile` (values in English). CGPA: convert percentages to a 4.0 scale only if the CV gives a percentage. Level = the degree they are currently studying or most recently completed. Skills: concrete tools and abilities. Achievements: their single most impressive line. Do not invent.",
      "In `reply`: one warm sentence naming 1–2 specific strengths you noticed in the CV, then ask for the most important missing item among: CGPA, graduation year, goals, financial need (ask gently). Max 45 words.",
    ].join("\n\n"),
    parts: [{ text: "Here is my CV." }, { image: input.file }],
    schema: { type: "object", properties: { language: TURN_SCHEMA.properties.language, profile: PROFILE_SCHEMA, reply: { type: "string" } }, required: ["profile", "reply"] },
    temperature: 0.3,
    maxOutputTokens: 900,
    tier: "fast",
    timeoutMs: 25_000,
    fetchImpl: input.fetchImpl,
  });
  // A CV can't say whether a family can afford fees; that must come from the student, never a guess.
  const { financialNeed: _guess, ...fromCv } = sanitizePatch(data.profile);
  const profile = mergeProfile(input.profile, fromCv);
  const missing = missingFields(profile);
  return { transcript: "", reply: (data.reply ?? "").trim(), language: input.language, profile, missing, done: missing.length === 0, model };
}
