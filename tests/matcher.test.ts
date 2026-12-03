import { test } from "node:test";
import assert from "node:assert/strict";
import { matchOpportunity, rankFeed, daysUntil } from "../src/lib/matcher.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";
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
