export type Level = "bachelor" | "master" | "phd";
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
  /** Questions the application asks the student to answer. */
  questions?: string[];
  /** Number of students who shared this post with Qadam. */
  shares?: number;
}

export interface Profile {
  name: string;
  level: Level;
  field: string;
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
