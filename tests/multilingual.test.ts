import { test, beforeEach } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { detectLang, hasForeignScript } from "../src/lib/language.ts";
import { regionOfCity, normalizeRegion } from "../src/lib/regions.ts";
import { matchOpportunity } from "../src/lib/matcher.ts";
import { sanitizePatch, missingFields, onboardTurn } from "../src/lib/onboard.ts";
import { analyzePost } from "../src/lib/posts.ts";
import { addShared, readAllShared } from "../src/lib/community.ts";
import { rulesPlan } from "../src/lib/prepare.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";
import type { Opportunity } from "../src/lib/types.ts";

process.env.QADAM_DATA_DIR = mkdtempSync(path.join(tmpdir(), "qadam-ml-"));
const now = new Date("2026-11-30T09:00:00Z");
const reply = (obj: unknown) => new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify(obj) } }] }), { status: 200 });

beforeEach(() => {
  (globalThis as { __qadamGemini?: unknown }).__qadamGemini = undefined;
});

test("language detection: Urdu script, Shahmukhi, Gurmukhi, Roman Urdu, English", () => {
  assert.equal(detectLang("میرا نام ثنا ہے اور میں کراچی میں رہتی ہوں"), "ur");
  assert.equal(detectLang("ساڈے گھر دے حالات ٹھیک نئیں، فیس دینا اوکھا اے"), "pa");
  assert.equal(detectLang("ਮੇਰਾ ਨਾਮ ਸਨਾ ਹੈ"), "pa");
  assert.equal(detectLang("mera naam bilal hai aur main BS kar raha hun"), "roman");
  assert.equal(detectLang("I study computer science in Lahore"), "en");
});

test("script guard catches Bengali/Gurmukhi letters slipped into Urdu or Shahmukhi replies", () => {
  assert.equal(hasForeignScript("سণা، تسيں اہل نہیں", "pa"), true);
  assert.equal(hasForeignScript("تسی فی الحال اہل نہیں او", "pa"), false);
  assert.equal(hasForeignScript("Haan, aap apply kar sakte hain", "roman"), false);
});

test("domicile rules: Karachi is Sindh, so a Punjab-only scholarship blocks with a clear reason", () => {
  assert.equal(regionOfCity("Karachi"), "Sindh");
  assert.equal(regionOfCity("multan"), "Punjab");
  assert.equal(normalizeRegion("KPK"), "Khyber Pakhtunkhwa");
  const peef: Opportunity = { ...OPPORTUNITIES[0], id: "peef", countries: [], levels: [], minCgpa: undefined, needBased: false, deadline: "2027-01-15", regions: ["Punjab"] };
  const karachi = matchOpportunity({ ...DEMO_PROFILE, city: "Karachi" }, peef, now);
  assert.equal(karachi.eligible, false);
  assert.match(karachi.blockers.join(), /Only for Punjab domicile \(you're in Sindh\)/);
  const lahore = matchOpportunity({ ...DEMO_PROFILE, city: "Lahore" }, peef, now);
  assert.ok(lahore.eligible && lahore.reasons.includes("Your Punjab domicile qualifies"));
  const unknown = matchOpportunity({ ...DEMO_PROFILE, city: "Chak 47" }, peef, now);
  assert.ok(unknown.eligible && unknown.reasons.some((r) => r.startsWith("Check your domicile")));
});

test("onboarding values are cleaned: percentages become CGPA, odd values are dropped", () => {
  const p = sanitizePatch({ name: " Bilal ", level: "BS Software Engineering", cgpa: 85, gradYear: 1999, skills: ["Python", "", "Flutter"], financialNeed: "yes" });
  assert.deepEqual(p, { name: "Bilal", level: "bachelor", cgpa: 3.4, skills: ["python", "flutter"] });
  assert.deepEqual(missingFields({ name: "Bilal", level: "bachelor" }), ["field", "cgpa", "gradYear", "city", "skills", "goals", "financialNeed"]);
});

test("an onboarding turn merges what Gemini heard and finishes only when the rules say so", async () => {
  process.env.GEMINI_API_KEY = "test-key";
  const fake = (async () =>
    reply({ transcript: "", language: "roman", profile: { field: "Software Engineering", cgpa: 3.2, gradYear: 2027, city: "Multan", skills: ["python"], goals: "Masters in Germany", financialNeed: true, name: "Bilal" }, reply: "Shabash Bilal!" })) as unknown as typeof fetch;
  try {
    const quiet = await onboardTurn({ history: [], profile: { level: "bachelor" }, language: "roman", text: "BZU Multan, CGPA 3.2, 2027 mein graduate", fetchImpl: fake });
    assert.equal(quiet.profile.financialNeed, undefined, "fee need is never inferred when the student didn't talk about money");
    assert.equal(quiet.done, false);
    const r = await onboardTurn({ history: [], profile: { level: "bachelor" }, language: "roman", text: "BZU Multan, CGPA 3.2, 2027 mein graduate. Ghar walon ke liye fees mushkil hai.", fetchImpl: fake });
    assert.equal(r.language, "roman");
    assert.equal(r.done, true);
    assert.equal(r.profile.city, "Multan");
    assert.equal(r.reply, "Shabash Bilal!");
  } finally {
    delete process.env.GEMINI_API_KEY;
  }
});

test("Check a post: pasted text works without Gemini; with Gemini a domicile-limited post is judged by the rules", async () => {
  delete process.env.GEMINI_API_KEY;
  const plain = await analyzePost({ text: "Fully funded AI Fellowship 2027 for students\nDeadline: 20 January 2027. Send your CV and a motivation letter." }, { ...DEMO_PROFILE, language: "en" }, { now });
  assert.equal(plain.via, "rules");
  assert.equal(plain.opportunity?.deadline, "2027-01-20");
  assert.equal(plain.opportunity?.verified, "shared");

  process.env.GEMINI_API_KEY = "test-key";
  let calls = 0;
  const fake = (async () => {
    calls += 1;
    if (calls === 1) return reply({ isOpportunity: true, title: "PEEF Undergraduate Scholarship 2027", org: "PEEF", type: "scholarship", deadline: "2027-01-15", eligibleRegions: ["Punjab"], levels: ["bachelor"], documents: ["Domicile", "Income certificate"], needBased: true });
    return new Response(JSON.stringify({ choices: [{ message: { content: "Abhi aap ke liye nahi — yeh sirf Punjab domicile ke liye hai." } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  (globalThis as { fetch: typeof fetch }).fetch = fake;
  const v = await analyzePost({ text: "PEEF scholarship ... Punjab domicile only ..." }, { ...DEMO_PROFILE, city: "Karachi", language: "roman" }, { now, fetchImpl: fake });
  assert.equal(v.via, "gemini");
  assert.deepEqual(v.opportunity?.regions, ["Punjab"]);
  assert.equal(v.match?.eligible, false);
  assert.match(v.reply, /Punjab/);
  delete process.env.GEMINI_API_KEY;
});

test("community feed: the same post shared by two students is one listing with two shares", async () => {
  const base = { ...OPPORTUNITIES[0], id: "shared-x", title: "Erasmus+ AI Summer School 2027", org: "EU", verified: "shared" as const, deadline: "2027-01-20" };
  await addShared(base, "first@x.pk", now);
  const second = await addShared({ ...base, id: "shared-y" }, "second@x.pk", now);
  assert.equal(second.shares, 2);
  assert.equal((await readAllShared(now)).filter((r) => /Erasmus\+ AI/.test(r.opportunity.title)).length, 1);
});

test("rules plan: dated steps inside the window, submit last; hackathons get ideas", () => {
  const chev = { ...OPPORTUNITIES.find((o) => o.id === "chevening")!, deadline: "2026-12-31" };
  const p = rulesPlan({ ...DEMO_PROFILE, language: "roman" }, chev, now, "roman");
  assert.ok(p.steps.length >= 4);
  assert.ok(p.steps.every((s) => s.due >= "2026-11-30" && s.due <= chev.deadline!));
  assert.equal(p.steps[p.steps.length - 1].kind, "submit");
  assert.match(p.headline, /plan/i);
  const hack = rulesPlan(DEMO_PROFILE, { ...chev, type: "hackathon", deadline: null }, now, "en");
  assert.equal(hack.hackathon?.ideas.length, 3);
  assert.ok(hack.steps.some((s) => s.kind === "team"));
});

test("a blocked Gemini key never strands a student: pasted posts fall back to the rules engine", async () => {
  process.env.GEMINI_API_KEY = "restricted-key";
  const blocked = (async () =>
    new Response(JSON.stringify([{ error: { code: 403, message: "Requests to this API generativelanguage.googleapis.com method google.ai.generativelanguage.resolve_api_key are blocked.", status: "PERMISSION_DENIED" } }]), { status: 403 })) as unknown as typeof fetch;
  try {
    const v = await analyzePost({ text: "Fully funded AI Fellowship 2027 for students\nDeadline: 20 January 2027. Send your CV." }, { ...DEMO_PROFILE, language: "en" }, { now, fetchImpl: blocked });
    assert.equal(v.via, "rules");
    assert.equal(v.opportunity?.deadline, "2027-01-20");
  } finally {
    delete process.env.GEMINI_API_KEY;
    (globalThis as { __qadamGemini?: unknown }).__qadamGemini = undefined;
  }
});

test("onboarding backstops: a clearly stated goal and money worry are never asked twice", async () => {
  const { goalFrom, needFrom } = await import("../src/lib/onboard.ts");
  const roman = "Main 2026 mein graduate hoon gi. Germany mein AI ka masters karna chahti hoon. Sach bataun to abu ki tankhwah kam hai, fees bohat mushkil hai.";
  assert.equal(goalFrom(roman), "Germany mein AI ka masters karna chahti hoon");
  assert.equal(needFrom(roman), true);
  assert.equal(needFrom("I want to do a PhD in the US. Fees are no problem for my family."), false);
  assert.equal(needFrom("میں جرمنی میں ماسٹرز کرنا چاہتی ہوں۔ فیس دینا بہت مشکل ہے۔"), true);
  assert.equal(goalFrom("Mera naam Ali hai, Lahore se hoon."), undefined);
  assert.equal(needFrom("Mera naam Ali hai, Lahore se hoon."), undefined);
});
