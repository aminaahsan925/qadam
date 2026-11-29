export type Level = "bachelor" | "master" | "phd";
export type OppType = "scholarship" | "fellowship" | "internship" | "job" | "grant";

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
  /** ISO date (YYYY-MM-DD) or null for rolling. */
  deadline: string | null;
  amount: string;
  summary: string;
  /** The essay or statement prompt the application asks for. */
  essayPrompt: string;
  /** Documents the applicant must attach. */
  documents: string[];
  applyUrl: string;
  /** Seed data is curated; always verify before you submit. */
  verified: "curated";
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
}

export interface MatchResult {
  opportunity: Opportunity;
  score: number;
  eligible: boolean;
  reasons: string[];
  blockers: string[];
  matchedSkills: string[];
  daysLeft: number | null;
}
