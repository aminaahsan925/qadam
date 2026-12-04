import { test } from "node:test";
import assert from "node:assert/strict";
import { matchOpportunity, rankFeed, daysUntil, needsFinishedBachelor } from "../src/lib/matcher.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";
import { optionalDetails } from "../src/lib/details.ts";
import { womenOnly } from "../src/lib/extractor.ts";
import type { Opportunity, Profile } from "../src/lib/types.ts";

const base: Opportunity = {
  id: "t",
  title: "Test",
  org: "Org",
  type: "scholarship",
  countries: [],
  levels: [],
  fields: [],
  skills: [],
  deadline: null,
  amount: "",
  summary: "",
  essayPrompt: "",
  documents: [],
  applyUrl: "",
  verified: "curated",
};
const baseProfile: Profile = {
  ...DEMO_PROFILE,
};
const TODAY = new Date("2026-11-29T00:00:00Z");

test("daysUntil counts whole days correctly", () => {
  assert.equal(daysUntil("2026-12-04", TODAY), 5);
  assert.equal(daysUntil(null, TODAY), null);
  assert.equal(daysUntil("2026-11-28", TODAY), -1);
});

test("country mismatch blocks eligibility", () => {
  const m = matchOpportunity({ ...baseProfile, country: "India" }, { ...base, countries: ["Pakistan"] }, TODAY);
  assert.equal(m.eligible, false);
  assert.match(m.blockers.join(" "), /Pakistan/);
});

test("low CGPA produces a specific blocker", () => {
  const m = matchOpportunity({ ...baseProfile, cgpa: 2.0 }, { ...base, minCgpa: 3.0 }, TODAY);
  assert.equal(m.eligible, false);
  assert.match(m.blockers.join(" "), /CGPA 3\.0/);
});

test("need-based opportunity blocks applicants without declared need", () => {
  const m = matchOpportunity({ ...baseProfile, financialNeed: false }, { ...base, needBased: true }, TODAY);
  assert.equal(m.eligible, false);
});

test("field and skill overlap raise the score", () => {
  const strong = matchOpportunity(
    { ...baseProfile, field: "Computer Science", skills: ["python", "sql"] },
    { ...base, fields: ["Computer Science"], skills: ["python", "sql"] },
    TODAY,
  );
  const weak = matchOpportunity(
    { ...baseProfile, field: "History", skills: [] },
    { ...base, fields: ["Computer Science"], skills: ["python", "sql"] },
    TODAY,
  );
  assert.ok(strong.score >= 70, `expected strong score, got ${strong.score}`);
  assert.ok(strong.score > weak.score);
  assert.ok(strong.reasons.length >= 2);
});

test("rankFeed puts eligible opportunities before ineligible ones and drops closed deadlines", () => {
  const closed: Opportunity = { ...base, id: "closed", deadline: "2025-01-01" };
  const open: Opportunity = { ...base, id: "open", deadline: "2027-05-01" };
  const feed = rankFeed(baseProfile, [closed, open], TODAY);
  assert.equal(feed.length, 1);
  assert.equal(feed[0].opportunity.id, "open");
});

test("the demo profile finds at least five real matches in the seed data", () => {
  const feed = rankFeed(DEMO_PROFILE, OPPORTUNITIES, TODAY);
  const eligible = feed.filter((m) => m.eligible);
  assert.ok(eligible.length >= 5, `expected 5+ matches, got ${eligible.length}`);
});

test("a live listing that doesn't say who can apply is a fit to check, not 'open to Pakistan'", () => {
  const live: Opportunity = { ...base, id: "live-1", verified: "live" };
  const m = matchOpportunity(baseProfile, live, TODAY);
  assert.equal(m.eligible, true);
  assert.equal(m.confirmed, false);
  assert.ok(!m.reasons.some((r) => r.startsWith("Open to students in")));
  assert.ok(m.reasons.some((r) => /doesn't say who can apply/.test(r)));
});

test("a live listing that says it is open to all, or names Pakistan, is confirmed", () => {
  const open = matchOpportunity(baseProfile, { ...base, verified: "live", openToAll: true }, TODAY);
  assert.equal(open.confirmed, true);
  assert.ok(open.reasons.includes(`Open to students in ${baseProfile.country}`));
  const named = matchOpportunity(baseProfile, { ...base, verified: "live", countries: ["Pakistan"], pakistanMentioned: true }, TODAY);
  assert.equal(named.confirmed, true);
});

test("a curated listing with no countries stays open to all", () => {
  const m = matchOpportunity(baseProfile, base, TODAY);
  assert.equal(m.confirmed, true);
});

test("confirmed fits rank above fits to check", () => {
  const unsure: Opportunity = { ...base, id: "unsure", verified: "live", fields: ["computer science"], skills: ["python"] };
  const sure: Opportunity = { ...base, id: "sure", verified: "live", openToAll: true };
  const feed = rankFeed(baseProfile, [unsure, sure], TODAY);
  assert.deepEqual(feed.map((m) => m.opportunity.id), ["sure", "unsure"]);
});

test("every curated listing says when it was checked, and none is closed to Pakistani students", () => {
  for (const o of OPPORTUNITIES) {
    assert.match(o.lastVerifiedAt ?? "", /^\d{4}-\d{2}-\d{2}$/, `${o.id} has no lastVerifiedAt`);
    assert.match(o.applyUrl, /^https:\/\//, `${o.id} apply link`);
    assert.ok(o.countries.length === 0 || o.countries.includes("Pakistan"), `${o.id} excludes Pakistan`);
    assert.ok(o.deadline || o.deadlineNote, `${o.id} has neither a deadline nor a note explaining why not`);
  }
});

test("age limits: clearly over blocks, borderline asks to check, unknown asks for the birth year", () => {
  const now = new Date("2026-12-03T00:00:00Z");
  const csc = OPPORTUNITIES.find((o) => o.id === "csc-china")!;
  const base = { ...DEMO_PROFILE, level: "bachelor" as const, country: "Pakistan" };
  const over = matchOpportunity({ ...base, birthYear: 1990 }, csc, now);
  assert.equal(over.eligible, false);
  assert.match(over.blockers.join(), /Age limit: under 35/);
  const edge = matchOpportunity({ ...base, birthYear: 1991 }, csc, now);
  assert.ok(edge.reasons.some((r) => /Check your exact date of birth/.test(r)));
  const young = matchOpportunity({ ...base, birthYear: 2003 }, csc, now);
  assert.ok(!young.blockers.some((b) => /Age/.test(b)) && !young.reasons.some((r) => /Age limit/.test(r)));
  assert.ok(matchOpportunity(base, csc, now).reasons.some((r) => /Add your birth year/.test(r)));
});

test("gender rules only block when the student has said their gender", () => {
  const now = new Date("2026-12-03T00:00:00Z");
  const opp = { ...OPPORTUNITIES[0], id: "women-x", genders: ["female" as const], countries: [], levels: [], minCgpa: undefined, deadline: "2027-02-01" };
  assert.equal(matchOpportunity({ ...DEMO_PROFILE, gender: "male" }, opp, now).eligible, false);
  assert.ok(matchOpportunity({ ...DEMO_PROFILE, gender: "female" }, opp, now).eligible);
  const unknown = matchOpportunity(DEMO_PROFILE, opp, now);
  assert.ok(unknown.eligible && unknown.reasons.some((r) => /add your gender/.test(r)));
});

test("English requirements are notes, never blockers: scores can be retaken", () => {
  const now = new Date("2026-12-03T00:00:00Z");
  const opp = { ...OPPORTUNITIES[0], id: "eng-x", english: { ielts: 7, moiAccepted: true }, countries: [], levels: [], minCgpa: undefined, deadline: "2027-02-01" };
  const low = matchOpportunity({ ...DEMO_PROFILE, englishTest: { kind: "ielts", score: 6.5 } }, opp, now);
  assert.ok(low.eligible && low.reasons.some((r) => /Needs IELTS 7 \(you have 6.5\)/.test(r)));
  assert.ok(matchOpportunity({ ...DEMO_PROFILE, englishTest: { kind: "moi" } }, opp, now).reasons.some((r) => /English-medium/.test(r)));
});

test("a stated domicile overrides the city's province", () => {
  const now = new Date("2026-12-03T00:00:00Z");
  const opp = { ...OPPORTUNITIES[0], id: "sindh-x", regions: ["Sindh"], countries: [], levels: [], minCgpa: undefined, deadline: "2027-02-01" };
  assert.equal(matchOpportunity({ ...DEMO_PROFILE, city: "Karachi", domicile: "Punjab" }, opp, now).eligible, false);
  assert.ok(matchOpportunity({ ...DEMO_PROFILE, city: "Lahore", domicile: "Sindh" }, opp, now).eligible);
});

test("women-only wording is detected; 'women encouraged' is not a restriction", () => {
  assert.equal(womenOnly("Scholarship for women in STEM 2027"), true);
  assert.equal(womenOnly("Female students only. Apply by March."), true);
  assert.equal(womenOnly("Open to all. Women are strongly encouraged to apply."), false);
});

test("optional profile details are cleaned, never rejected", () => {
  assert.deepEqual(optionalDetails({ birthYear: "2003", gender: "female", domicile: "KPK", englishTest: { kind: "ielts", score: "6.5" } }), { birthYear: 2003, gender: "female", domicile: "Khyber Pakhtunkhwa", englishTest: { kind: "ielts", score: 6.5 } });
  assert.deepEqual(optionalDetails({ birthYear: 1800, gender: "x", englishTest: { kind: "ielts", score: 40 } }), { englishTest: { kind: "ielts" } });
});

test("a third-year BS student is never matched to master's-only programmes", () => {
  const third = { ...DEMO_PROFILE, level: "bachelor" as const, field: "Computer Science", cgpa: 3.4, gradYear: 2028, city: "Lahore", financialNeed: true, experienceYears: 0 };
  const today = new Date("2026-12-04");
  for (const name of ["Chevening", "PEEF Master", "Erasmus Mundus", "DAAD EPOS", "Fulbright"]) {
    const opp = OPPORTUNITIES.find((o) => o.title.startsWith(name));
    assert.ok(opp, name);
    const m = matchOpportunity(third, opp!, today);
    assert.equal(m.eligible, false, `${opp!.title} should not match`);
    assert.ok(m.blockers.some((b) => /finished bachelor's/.test(b)), opp!.title);
  }
  const hec = OPPORTUNITIES.find((o) => o.title === "HEC Need-Based Scholarship")!;
  assert.equal(matchOpportunity(third, hec, today).eligible, true);
});

test("a final-year student can still apply for a master's starting after graduation", () => {
  const final = { ...DEMO_PROFILE, level: "bachelor" as const, cgpa: 3.6, gradYear: 2027, financialNeed: true };
  const erasmus = OPPORTUNITIES.find((o) => o.title.startsWith("Erasmus Mundus"))!;
  const m = matchOpportunity(final, erasmus, new Date("2026-12-04"));
  assert.ok(!m.blockers.some((b) => /finished bachelor's/.test(b)));
});

test("live listings: a master's in the title needs a finished degree; undergraduate ones don't", () => {
  const base = { type: "scholarship" as const, levels: [], summary: "" };
  assert.equal(needsFinishedBachelor({ ...base, title: "Fully Funded Master's Scholarships in Germany 2027" }), true);
  assert.equal(needsFinishedBachelor({ ...base, title: "PhD Positions at TU Delft" }), true);
  assert.equal(needsFinishedBachelor({ ...base, title: "RESCO Erasmus Mundus Scholarship 2027 (Fully Funded)" }), true);
  assert.equal(needsFinishedBachelor({ ...base, title: "Commonwealth Shared Scholarship 2027 in UK (Fully Funded)" }), true);
  assert.equal(needsFinishedBachelor({ ...base, title: "Queen Elizabeth Commonwealth Scholarships 2027 | Fully Funded" }), true);
  assert.equal(needsFinishedBachelor({ ...base, title: "Undergraduate Scholarships in Turkey 2027" }), false);
  assert.equal(needsFinishedBachelor({ ...base, type: "internship" as const, title: "Master's students summer internship" }), false);
});
