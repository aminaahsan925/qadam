import { promises as fs } from "fs";
import path from "path";
import type { Profile } from "./types";
import { optionalDetails } from "./details.ts";

const FILE = path.join(process.cwd(), "data", "profiles.json");

export const DEMO_PROFILE: Profile = {
  name: "Demo Student",
  level: "bachelor",
  field: "Computer Science",
  cgpa: 3.4,
  gradYear: 2027,
  city: "Lahore",
  country: "Pakistan",
  skills: ["python", "javascript", "react", "sql", "git", "data"],
  languages: ["English", "Urdu"],
  achievements: "Built a donation-tracking app used by three local charities, handling about 400 records a month",
  experienceYears: 1,
  financialNeed: true,
  goals: "I want to build software and data tools that help small organisations in Pakistan run more efficiently, and later lead a team doing it at scale.",
  cvText: "Demo CV text",
};

/**
 * Profile outside a signed-in request (tests, cron): a local data/profiles.json
 * if one exists, otherwise the demo profile. Request code uses currentProfile()
 * from profile.ts instead.
 */
export async function getProfile(): Promise<Profile> {
  try {
    const raw = await fs.readFile(FILE, "utf8");
    return JSON.parse(raw) as Profile;
  } catch {
    return DEMO_PROFILE;
  }
}


export function validateProfile(input: unknown): { ok: true; profile: Profile } | { ok: false; errors: string[] } {
  const errors: string[] = [];
  const p = (input ?? {}) as Record<string, unknown>;
  const str = (k: string, max = 200) => (typeof p[k] === "string" ? (p[k] as string).trim().slice(0, max) : "");
  const list = (k: string) =>
    Array.isArray(p[k]) ? (p[k] as unknown[]).map((x) => String(x).trim()).filter(Boolean) : String(p[k] ?? "").split(",").map((s) => s.trim()).filter(Boolean);

  const name = str("name");
  if (!name) errors.push("Name is required");
  const level = str("level");
  if (!["bachelor", "master", "phd"].includes(level)) errors.push("Level must be bachelor, master or phd");
  const cgpa = Number(p.cgpa);
  if (!Number.isFinite(cgpa) || cgpa < 0 || cgpa > 4) errors.push("CGPA must be between 0 and 4");
  const gradYear = Number(p.gradYear);
  if (!Number.isInteger(gradYear) || gradYear < 2000 || gradYear > 2040) errors.push("Graduation year looks wrong");
  const experienceYears = Number(p.experienceYears ?? 0);
  if (!Number.isFinite(experienceYears) || experienceYears < 0) errors.push("Experience must be 0 or more");
  if (errors.length) return { ok: false, errors };

  return {
    ok: true,
    profile: {
      name,
      level: level as Profile["level"],
      field: str("field") || "Computer Science",
      university: str("university", 120) || undefined,
      cgpa: Math.round(cgpa * 100) / 100,
      gradYear,
      city: str("city"),
      country: str("country") || "Pakistan",
      skills: list("skills").map((s) => s.toLowerCase().slice(0, 40)).slice(0, 25),
      languages: list("languages").map((s) => s.slice(0, 30)).slice(0, 8),
      achievements: str("achievements", 800),
      experienceYears,
      financialNeed: p.financialNeed === true || p.financialNeed === "true" || p.financialNeed === "on",
      goals: str("goals", 800),
      cvText: str("cvText", 20_000) || undefined,
      language: (["en", "ur", "roman", "pa"] as const).find((l) => l === p.language),
      ...optionalDetails(p),
    },
  };
}
