import type { Profile } from "./types.ts";

export interface OnboardStep {
  id: keyof Profile | "done";
  key: string;
  ask: string;
  placeholder?: string;
  parse: (text: string, prof: Partial<Profile>) => Partial<Profile>;
}

/**
 * A guided conversation that replaces the 11-field profile form.
 * Each turn asks one thing, parses the answer deterministically, and
 * moves on. If GEMINI_API_KEY is set, the live /api/onboard route can
 * ask the follow-ups in a more natural voice; without it, the deterministic
 * flow still works.
 */
export const STEPS: OnboardStep[] = [
  {
    id: "name",
    key: "name",
    ask: "Salam! I'm Qadam — your counselor. Let's set up in 60 seconds. First, what should I call you?",
    placeholder: "Amina Ahsan",
    parse: (t, p) => ({ ...p, name: t.trim() }),
  },
  {
    id: "level",
    key: "level",
    ask: "Nice to meet you, {name}. Are you in a bachelor's, master's or PhD programme right now?",
    placeholder: "bachelor / master / phd",
    parse: (t, p) => ({ ...p, level: /master/i.test(t) ? "master" : /phd|doctor/i.test(t) ? "phd" : "bachelor" }),
  },
  {
    id: "field",
    key: "field",
    ask: "What's your field of study?",
    placeholder: "Computer Science",
    parse: (t, p) => ({ ...p, field: t.trim() || "Computer Science" }),
  },
  {
    id: "cgpa",
    key: "cgpa",
    ask: "What's your CGPA out of 4?",
    placeholder: "3.4",
    parse: (t, p) => ({ ...p, cgpa: parseCgpa(t) }),
  },
  {
    id: "gradYear",
    key: "gradYear",
    ask: "Which year do you graduate?",
    placeholder: "2027",
    parse: (t, p) => ({ ...p, gradYear: parseYear(t) }),
  },
  {
    id: "city",
    key: "city",
    ask: "Which city are you in? (Country next.)",
    placeholder: "Lahore",
    parse: (t, p) => ({ ...p, city: t.trim() }),
  },
  {
    id: "country",
    key: "country",
    ask: "And which country?",
    placeholder: "Pakistan",
    parse: (t, p) => ({ ...p, country: t.trim() || "Pakistan" }),
  },
  {
    id: "skills",
    key: "skills",
    ask: "List the skills or tools you actually work with. I'll use these to score your matches.",
    placeholder: "python, react, sql, research, leadership",
    parse: (t, p) => ({ ...p, skills: t.split(/[,\n]/).map((s) => s.trim().toLowerCase()).filter(Boolean) }),
  },
  {
    id: "achievements",
    key: "achievements",
    ask: "Tell me one concrete thing you've built, led, or won. One line. I'll quote it in every application.",
    placeholder: "Built a donation-tracking app used by three charities, 400 records a month",
    parse: (t, p) => ({ ...p, achievements: t.trim() }),
  },
  {
    id: "goals",
    key: "goals",
    ask: "What do you want next — the next 12 to 24 months? Be specific, even if it's a dream.",
    placeholder: "A funded master's in Germany so I can build data tools for health NGOs at home",
    parse: (t, p) => ({ ...p, goals: t.trim() }),
  },
  {
    id: "financialNeed",
    key: "financialNeed",
    ask: "Last one — would your family qualify for need-based support? (yes / no)",
    placeholder: "yes",
    parse: (t, p) => ({ ...p, financialNeed: /^y/i.test(t.trim()) }),
  },
  {
    id: "done",
    key: "done",
    ask: "You're set. Opening your feed with your matches now.",
    parse: (_, p) => p,
  },
];

/** "3.4", "3.4/4", "3.4 out of 4", "3,4" → 3.4; a percentage like "85%" is converted (85 / 25 = 3.4). */
export function parseCgpa(text: string): number {
  const m = /(\d+(?:[.,]\d+)?)/.exec(text);
  if (!m) return 0;
  const n = Number(m[1].replace(",", "."));
  if (!Number.isFinite(n)) return 0;
  if (n <= 4) return Math.round(n * 100) / 100;
  if (n <= 5 && /\/\s*5|out of 5/i.test(text)) return Math.round((n / 5) * 4 * 100) / 100;
  if (n <= 100) return Math.round(Math.min(4, n / 25) * 100) / 100;
  return 0;
}

/** "2027", "June 2027", "class of 27" → 2027. Falls back to next year. */
export function parseYear(text: string): number {
  const full = /\b(20\d{2})\b/.exec(text);
  if (full) return Number(full[1]);
  const short = /\b(\d{2})\b/.exec(text);
  if (short) return 2000 + Number(short[1]);
  return new Date().getFullYear() + 1;
}

export function fillAsk(ask: string, p: Partial<Profile>): string {
  return ask.replace(/\{(\w+)\}/g, (_, k) => String((p as any)[k] ?? ""));
}

export function completeProfile(p: Partial<Profile>): Profile {
  return {
    name: p.name ?? "Student",
    level: p.level ?? "bachelor",
    field: p.field ?? "Computer Science",
    cgpa: p.cgpa ?? 3.0,
    gradYear: p.gradYear ?? new Date().getFullYear() + 1,
    city: p.city ?? "Lahore",
    country: p.country ?? "Pakistan",
    skills: p.skills ?? [],
    languages: p.languages ?? ["English"],
    achievements: p.achievements ?? "",
    experienceYears: p.experienceYears ?? 0,
    financialNeed: p.financialNeed ?? false,
    goals: p.goals ?? "",
    cvText: p.cvText,
  };
}
