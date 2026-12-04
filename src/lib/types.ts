export type Level = "bachelor" | "master" | "phd";
export type Gender = "female" | "male" | "other";
export type EnglishTest = "ielts" | "toefl" | "duolingo" | "moi";
export type OppType = "scholarship" | "fellowship" | "internship" | "job" | "grant" | "program" | "hackathon";

export interface Opportunity {
  id: string;
  title: string;
  org: string;
  type: OppType;
  /** Countries where the applicant must live or be a citizen. Empty = anywhere. */
  countries: string[];
  /** Degree levels the applicant must hold or be pursuing. Empty = any. */
  levels: Level[];
  /** Funds master's/PhD study: a bachelor's must be finished before it starts. Inferred from the text when unset. */
  forGraduates?: boolean;
  /** Fields that fit. Empty = any field. */
  fields: string[];
  /** Minimum CGPA on a 4.0 scale. */
  minCgpa?: number;
  /** Requires demonstrated financial need. */
  needBased?: boolean;
  /** Skills the opportunity values. */
  skills: string[];
  /** ISO date (YYYY-MM-DD), only when an official page states it; otherwise null. */
  deadline: string | null;
  /** When there is no date: the usual window, or why there's none ("each course sets its own"). */
  deadlineNote?: string;
  /** Curated listings: the day the facts were last checked on the official page (YYYY-MM-DD). */
  lastVerifiedAt?: string;
  amount: string;
  summary: string;
  /** The essay or statement prompt the application asks for. */
  essayPrompt: string;
  /** Documents the applicant must attach. */
  documents: string[];
  applyUrl: string;
  /** "curated" = hand-checked seed data; "live" = extracted from a feed today. Always verify before submitting. */
  verified: "curated" | "live" | "shared";
  /** Where the programme takes place (display only, never an eligibility rule). */
  hostCountry?: string;
  /** Feed the listing was discovered on. */
  source?: string;
  /** When the source published the listing (ISO). */
  publishedAt?: string;
  /** The listing names Pakistani applicants as eligible (not merely mentions Pakistan). */
  pakistanMentioned?: boolean;
  /**
   * The listing explicitly says any nationality may apply ("international students",
   * "all nationalities"). Lets an empty `countries` on a live or shared listing mean
   * "open" rather than "not stated".
   */
  openToAll?: boolean;
  /** Scam red flags found in a shared post. */
  risk?: { level: "low" | "medium" | "high"; flags: string[] };
  /** Pakistani provinces/regions whose domicile holders may apply. Empty = any. */
  regions?: string[];
  /** Only open to these genders (e.g. women-only programmes). Empty or missing = any. */
  genders?: Gender[];
  /**
   * Age limit by the applicant's current level: they must be younger than this.
   * `ageOn` is the date the age is measured on (YYYY-MM-DD), when the programme states one.
   */
  ageBelow?: Partial<Record<Level, number>>;
  ageOn?: string;
  /** Minimum English test scores, and whether an English-medium degree can replace them. */
  english?: { ielts?: number; toefl?: number; duolingo?: number; moiAccepted?: boolean };
  /** Questions the application asks the student to answer. */
  questions?: string[];
  /** Number of students who shared this post with Qadam. */
  shares?: number;
}

export interface Profile {
  name: string;
  level: Level;
  field: string;
  /** University or college, e.g. "FAST-NUCES Lahore". */
  university?: string;
  cgpa: number;
  gradYear: number;
  city: string;
  country: string;
  skills: string[];
  languages: string[];
  achievements: string;
  experienceYears: number;
  financialNeed: boolean;
  goals: string;
  cvText?: string;
  /** Optional eligibility details. Asked for only because some programmes depend on them. */
  birthYear?: number;
  gender?: Gender;
  /** Province of domicile, when it differs from the city's province. */
  domicile?: string;
  /** Best English test so far. "moi" = English-medium degree letter. */
  englishTest?: { kind: EnglishTest; score?: number };
  /** Language the student prefers Qadam to speak: en | ur | roman | pa. */
  language?: "en" | "ur" | "roman" | "pa";
}

export interface MatchResult {
  opportunity: Opportunity;
  score: number;
  eligible: boolean;
  reasons: string[];
  blockers: string[];
  matchedSkills: string[];
  daysLeft: number | null;
  /**
   * True when who-can-apply is known: a hand-checked listing, or a live/shared one
   * that names its countries or says it is open to all. False means "no blocker
   * found, but the listing doesn't say": the student must check the official page.
   */
  confirmed: boolean;
}
