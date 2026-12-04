import type { Opportunity, Profile, MatchResult } from "./types";
import { regionOfCity, normalizeRegion } from "./regions.ts";

const norm = (s: string) => s.trim().toLowerCase();

const DAY_MS = 24 * 60 * 60 * 1000;

/** Whole days from `today` to the deadline. null for rolling listings. */
export function daysUntil(deadline: string | null, today: Date): number | null {
  if (!deadline) return null;
  const end = Date.UTC(Number(deadline.slice(0, 4)), Number(deadline.slice(5, 7)) - 1, Number(deadline.slice(8, 10)));
  const start = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
  return Math.round((end - start) / DAY_MS);
}

/**
 * Rules-first matcher. Hard requirements become blockers. Soft fit
 * (field, skills, CGPA headroom, need, location) produces a 0–100 score
 * and human-readable reasons. This is deterministic, so it is testable and
 * costs nothing to run. An LLM can rephrase the reasons later, but never
 * decides eligibility.
 */
export function matchOpportunity(profile: Profile, opp: Opportunity, today: Date): MatchResult {
  const blockers: string[] = [];
  const reasons: string[] = [];

  const daysLeft = daysUntil(opp.deadline, today);
  if (daysLeft !== null && daysLeft < 0) blockers.push("Deadline has passed");

  if (opp.levels.length && !opp.levels.includes(profile.level)) {
    blockers.push(`Requires ${opp.levels.join(" or ")} level`);
  }
  if (opp.countries.length && !opp.countries.map(norm).includes(norm(profile.country))) {
    blockers.push(`Open to ${opp.countries.join(", ")} only`);
  }
  if (opp.minCgpa && profile.cgpa < opp.minCgpa) {
    blockers.push(`Needs CGPA ${opp.minCgpa.toFixed(1)}+ (you have ${profile.cgpa.toFixed(2)})`);
  }
  if (opp.needBased && !profile.financialNeed) {
    blockers.push("Requires demonstrated financial need");
  }
  const domicileNote = (() => {
    if (!opp.regions?.length) return null;
    const region = (profile.domicile && normalizeRegion(profile.domicile)) || regionOfCity(profile.city);
    if (!region) return `Check your domicile: only for ${opp.regions.join(" or ")}`;
    if (!opp.regions.includes(region)) {
      blockers.push(`Only for ${opp.regions.join(" or ")} domicile (you're in ${region})`);
      return null;
    }
    return `Your ${region} domicile qualifies`;
  })();

  const notes = personalRules(profile, opp, today, blockers);

  // Live listings are parsed from feeds: a field the text doesn't state is unknown, not "open to all",
  // so missing data earns less than a confirmed fit.
  const sparse = opp.verified === "live";

  // Field fit (30 points)
  let score = 0;
  if (opp.fields.length === 0) {
    score += sparse ? 12 : 20;
    reasons.push(sparse ? "No field restriction stated in the listing" : "Open to any field");
  } else if (opp.fields.map(norm).includes(norm(profile.field))) {
    score += 30;
    reasons.push(`Fits your field: ${profile.field}`);
  }
  // A different field lowers the score but never blocks: many programmes accept any discipline.

  // Skills overlap (30 points)
  const have = new Set(profile.skills.map(norm));
  const matchedSkills = opp.skills.filter((s) => have.has(norm(s)));
  if (opp.skills.length) {
    score += Math.round((sparse ? 15 : 30) * (matchedSkills.length / opp.skills.length));
    if (matchedSkills.length) reasons.push(`Your skills match: ${matchedSkills.join(", ")}`);
  } else {
    score += sparse ? 8 : 15;
  }

  // CGPA headroom (15 points)
  if (!opp.minCgpa) {
    score += sparse ? 6 : 10;
  } else {
    const headroom = Math.min(1, Math.max(0, (profile.cgpa - opp.minCgpa) / 1.0));
    score += Math.round(15 * headroom);
    if (profile.cgpa >= opp.minCgpa + 0.3) reasons.push(`Your CGPA (${profile.cgpa.toFixed(2)}) clears the bar comfortably`);
  }

  // Need fit (10 points)
  if (opp.needBased && profile.financialNeed) {
    score += 10;
    reasons.push("Built for students with financial need, which you have");
  } else if (!opp.needBased) {
    score += 5;
  }

  // Location and language (15 points). An empty country list on a hand-checked listing means
  // "open to all"; on a live or shared one it only means the text didn't say, so it earns nothing
  // and the student is told to check.
  const countryNamed = opp.countries.map(norm).includes(norm(profile.country));
  const confirmed = countryNamed || opp.countries.length > 0 || !sparseEligibility(opp);
  if (countryNamed || (opp.countries.length === 0 && confirmed)) {
    score += 10;
    reasons.push(`Open to students in ${profile.country}`);
  } else if (opp.countries.length === 0) {
    reasons.push("The listing doesn't say who can apply. Check the official page before you prepare.");
  }
  if (profile.languages.map(norm).includes("english")) score += 5;
  if (domicileNote) reasons.push(domicileNote);
  reasons.push(...notes);
  if (opp.pakistanMentioned && norm(profile.country) === "pakistan" && !countryNamed) {
    score += 5;
    reasons.unshift("Names Pakistani applicants explicitly");
  }

  // A live listing with a confirmed deadline is actionable today.
  if (sparse && opp.deadline) score += 4;

  // Deadline urgency is shown, not scored. A fit that closes next week still counts.
  if (daysLeft !== null && daysLeft >= 0 && daysLeft <= 30) reasons.push(`Closes in ${daysLeft} day${daysLeft === 1 ? "" : "s"}`);

  const eligible = blockers.length === 0;
  return {
    opportunity: opp,
    score: eligible ? Math.min(100, score) : 0,
    eligible,
    reasons,
    blockers,
    matchedSkills,
    daysLeft,
    confirmed: eligible && (confirmed || Boolean(opp.pakistanMentioned)),
  };
}

const GENDER_WORD = { female: "women", male: "men", other: "other genders" } as const;
const TEST_NAME = { ielts: "IELTS", toefl: "TOEFL iBT", duolingo: "Duolingo English Test" } as const;

/**
 * Gender, age and English rules. A hard limit the student clearly misses becomes a blocker;
 * anything that depends on a detail they haven't given (or can still change, like a test
 * score) becomes a note telling them what to check.
 */
function personalRules(profile: Profile, opp: Opportunity, today: Date, blockers: string[]): string[] {
  const notes: string[] = [];

  if (opp.genders?.length) {
    const only = opp.genders.map((g) => GENDER_WORD[g]).join(" or ");
    if (!profile.gender) notes.push(`Only for ${only}: add your gender to your profile to confirm`);
    else if (!opp.genders.includes(profile.gender)) blockers.push(`Only for ${only}`);
    else notes.push(`Open to ${only}, which includes you`);
  }

  const limit = opp.ageBelow?.[profile.level];
  if (limit) {
    if (!profile.birthYear) {
      notes.push(`Age limit: under ${limit}. Add your birth year to check`);
    } else {
      // With only a birth year, age on the reference date is one of two values.
      const on = opp.ageOn ? Number(opp.ageOn.slice(0, 4)) : today.getUTCFullYear();
      const youngest = on - profile.birthYear - 1;
      const oldest = on - profile.birthYear;
      if (youngest >= limit) blockers.push(`Age limit: under ${limit}${opp.ageOn ? ` on ${opp.ageOn}` : ""}`);
      else if (oldest >= limit) notes.push(`Age limit: under ${limit}${opp.ageOn ? ` on ${opp.ageOn}` : ""}. Check your exact date of birth`);
    }
  }

  const eng = opp.english;
  if (eng && (eng.ielts || eng.toefl || eng.duolingo)) {
    const needs = (["ielts", "toefl", "duolingo"] as const).filter((k) => eng[k]).map((k) => `${TEST_NAME[k]} ${eng[k]}`).join(" / ");
    const t = profile.englishTest;
    if (t?.kind === "moi") {
      notes.push(eng.moiAccepted ? "Your English-medium degree letter may replace the English test" : `Needs ${needs}; an English-medium letter isn't listed as enough`);
    } else if (t && eng[t.kind] && typeof t.score === "number") {
      const min = eng[t.kind]!;
      notes.push(t.score >= min ? `Your ${TEST_NAME[t.kind]} ${t.score} meets the ${min} needed` : `Needs ${TEST_NAME[t.kind]} ${min} (you have ${t.score}): retake before the deadline`);
    } else {
      notes.push(`English test needed: ${needs}${eng.moiAccepted ? ", or an English-medium degree letter" : ""}`);
    }
  }
  return notes;
}

/** Live and shared listings are parsed from text; only an explicit statement makes them open to all. */
function sparseEligibility(opp: Opportunity): boolean {
  return (opp.verified === "live" || opp.verified === "shared") && !opp.openToAll;
}

/** Confirmed fits first, then fits to check, then the rest; by score, then soonest deadline. Closed listings are dropped. */
export function rankFeed(profile: Profile, opps: Opportunity[], today: Date): MatchResult[] {
  return opps
    .map((o) => matchOpportunity(profile, o, today))
    .filter((m) => !m.blockers.some((b) => b.startsWith("Deadline")))
    .sort((a, b) => {
      if (a.eligible !== b.eligible) return a.eligible ? -1 : 1;
      if (a.confirmed !== b.confirmed) return a.confirmed ? -1 : 1;
      if (b.score !== a.score) return b.score - a.score;
      return (a.daysLeft ?? 9999) - (b.daysLeft ?? 9999);
    });
}
