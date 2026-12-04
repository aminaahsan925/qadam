import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync, mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { parseFeed, fetchFeed, decodeEntities, FeedError } from "../src/lib/fetcher.ts";
import { itemToOpportunity, rejectReason, parseDeadline, titleTokens, sameStory } from "../src/lib/extractor.ts";
import { runDiscovery, readDiscovery, writeDiscovery } from "../src/lib/discovery.ts";
import type { Source } from "../src/lib/sources.ts";

// Never touch the real ./data store from tests.
process.env.QADAM_DATA_DIR = mkdtempSync(path.join(tmpdir(), "qadam-test-"));

const fixture = (name: string) => readFileSync(new URL(`./fixtures/${name}`, import.meta.url), "utf8");
const src = (id: string, news = false): Source => ({ id, name: id, url: `https://example.org/${id}`, tag: "scholarship", news });

test("parseFeed reads a real WordPress feed, decoding numeric entities and full post bodies", () => {
  const items = parseFeed(fixture("scholarshipscorner.xml"), src("scorner"));
  assert.equal(items.length, 3);
  assert.equal(items[0].title, "World Impact Forum 2027 in Portugal | GIIC WIF 2027");
  assert.ok(items.every((i) => /^https:\/\//.test(i.link)));
  assert.ok(items[1].content.length > 500, "content:encoded is captured");
  assert.ok(!/&#\d+;|<p>/.test(items[1].content), "body is plain text");
});

test("extractor pulls deadline, level, host country, funding and documents from a real PhD listing", () => {
  const item = parseFeed(fixture("scholarshipscorner.xml"), src("scorner"))[1];
  const opp = itemToOpportunity(item);
  assert.match(opp.title, /UCL EPSRC/);
  assert.equal(opp.type, "scholarship");
  assert.deepEqual(opp.levels, ["master", "phd"]);
  assert.equal(opp.hostCountry, "United Kingdom");
  assert.deepEqual(opp.countries, [], "host country is never turned into an eligibility rule");
  assert.match(opp.amount, /^Fully funded · £26,022$/);
  assert.equal(opp.deadline, "2027-01-08");
  assert.ok(opp.documents.length >= 3);
  assert.equal(opp.verified, "live");
});

test("listicles and weekly roundups are rejected, concrete programmes kept", () => {
  const items = parseFeed(fixture("scholars4dev.xml"), src("s4d"));
  const verdicts = items.map((i) => [i.title.slice(0, 30), rejectReason(i)]);
  assert.equal(verdicts[0][1], "listicle");
  assert.equal(verdicts[1][1], "listicle");
  assert.equal(verdicts[2][1], null);
  const geneva = itemToOpportunity(items[2]);
  assert.deepEqual(geneva.fields, ["Law"]);
  assert.equal(geneva.deadline, "2027-01-17");
});

test("Google News: publisher stripped, video dropped, same story from four outlets merged", () => {
  const items = parseFeed(fixture("googlenews.xml"), src("gn", true));
  const kept = items.filter((i) => !rejectReason(i, { news: true, now: new Date(items[0].pubDate) }));
  assert.ok(items.some((i) => rejectReason(i, { news: true }) === "video"));
  const opps = kept.map((i) => itemToOpportunity(i, { news: true }));
  const russiaRaw = opps.find((o) => /russia/i.test(o.title))!;
  assert.equal(russiaRaw.org, "ProPakistani", "publisher becomes the org");
  assert.ok(!/ProPakistani/.test(russiaRaw.title), "publisher suffix removed from title");
  const china = opps.filter((o) => /china/i.test(o.title) && /61/.test(o.title));
  assert.ok(china.length >= 2);
  const t0 = titleTokens(china[0].title);
  assert.ok(china.every((o) => sameStory(t0, titleTokens(o.title))), "all '61 Chinese scholarships' stories match");
  const russia = opps.find((o) => /russia/i.test(o.title));
  assert.ok(russia && !sameStory(t0, titleTokens(russia.title)), "different countries never merge");
  assert.ok(china[0].pakistanMentioned);
  assert.equal(china[0].hostCountry, "China");
});

test("parseDeadline handles the formats real feeds use", () => {
  assert.equal(parseDeadline("Deadline: 15 Jan 2027 Last updated"), "2027-01-15");
  assert.equal(parseDeadline("Apply by March 3rd, 2027."), "2027-03-03");
  assert.equal(parseDeadline("Applications close 2027-02-28"), "2027-02-28");
  assert.equal(parseDeadline("Deadline:  January 18, 2027, at 11:59 PM CET"), "2027-01-18");
  assert.equal(parseDeadline("Deadline: Unspecified. Applications are open"), null);
  assert.equal(parseDeadline("sorted soonest deadline first"), null);
  assert.equal(parseDeadline("Deadline: February 30, 2027"), null, "impossible dates are rejected");
});

test("decodeEntities handles named, decimal and hex entities", () => {
  assert.equal(decodeEntities("A &#8211; B &#x2014; C &amp; D &rsquo;"), "A – B — C & D ’");
});

test("an HTML bot wall is reported as not-a-feed instead of zero items", () => {
  assert.throws(() => parseFeed("<!DOCTYPE html><html><body>Just a moment...</body></html>", src("x")), (e: FeedError) => e.kind === "not-feed");
});

test("fetchFeed retries a 503 once, and fails fast on a 404", async () => {
  let calls = 0;
  const flaky = (async () => {
    calls += 1;
    return calls === 1 ? new Response("busy", { status: 503 }) : new Response(fixture("scholarshipscorner.xml"), { status: 200 });
  }) as typeof fetch;
  const items = await fetchFeed(src("flaky"), { fetchImpl: flaky });
  assert.equal(calls, 2);
  assert.equal(items.length, 3);

  let calls404 = 0;
  const gone = (async () => { calls404 += 1; return new Response("nope", { status: 404 }); }) as typeof fetch;
  await assert.rejects(fetchFeed(src("gone"), { fetchImpl: gone }), (e: FeedError) => e.kind === "http" && e.status === 404);
  assert.equal(calls404, 1);
});

test("runDiscovery isolates a failing source, records per-source status, and persists", async () => {
  await writeDiscovery({ runs: [], items: [] });
  const feeds: Record<string, string> = { a: fixture("scholarshipscorner.xml"), b: fixture("googlenews.xml") };
  const fake = (async (url: string | URL) => {
    const id = String(url).split("/").pop()!;
    return id in feeds ? new Response(feeds[id], { status: 200 }) : new Response("down", { status: 500 });
  }) as typeof fetch;
  const r = await runDiscovery(new Date("2026-11-30T06:00:00Z"), { sources: [src("a"), src("b", true), src("dead")], fetchImpl: fake, trigger: "cron" });
  const byId = Object.fromEntries(r.run.sources!.map((s) => [s.id, s]));
  assert.equal(byId.a.ok, true);
  assert.equal(byId.b.ok, true);
  assert.equal(byId.dead.ok, false);
  assert.ok(r.newItems > 3);
  assert.ok((r.run.rejected?.duplicate ?? 0) >= 2, "cross-outlet duplicates were merged");
  const stored = await readDiscovery();
  assert.equal(stored.items.length, r.state.items.length);
  assert.equal(stored.runs[0].trigger, "cron");

  const again = await runDiscovery(new Date("2026-11-30T07:00:00Z"), { sources: [src("a"), src("b", true)], fetchImpl: fake });
  assert.equal(again.newItems, 0, "a second sweep of the same feeds adds nothing");
});

test("eligibility is read from listing titles: other nationalities and local grants are not open to Pakistan", async () => {
  const { eligibilityFromText } = await import("../src/lib/extractor.ts");
  const cases: [string, string, Parameters<typeof eligibilityFromText>[2], string[]][] = [
    ["Pakistan offers 500 fully funded scholarships to Bangladeshi students", "", "scholarship", ["Bangladesh"]],
    ["Ruth First Scholarship for Southern Africans at Durham University", "", "scholarship", ["Africa"]],
    ["Iso Lomso Fellowships 2027 for Early Career African Researchers", "", "fellowship", ["Africa"]],
    ["UIDAI Opens Applications For Technical Internship 2026 In Delhi", "", "internship", ["India"]],
    ["Meta AI Impact Grant for Startups and Developers in Nigeria", "", "grant", ["Nigeria"]],
    ["Pakistani Students Can Apply for Taiwan Scholarships", "", "scholarship", ["Pakistan"]],
    ["Mitacs Globalink Research Internship in Canada", "", "internship", []],
  ];
  for (const [title, body, type, countries] of cases) assert.deepEqual(eligibilityFromText(title, body, type).countries, countries, title);
  // Pakistan as the host is not Pakistan as the applicant.
  assert.equal(eligibilityFromText("Pakistan offers 500 scholarships to Bangladeshi students", "", "scholarship").pakistanMentioned, undefined);
  assert.equal(eligibilityFromText("GRIPS Scholarships for International Students", "", "scholarship").openToAll, true);
});

test("undated listings age out after 30 days; dated ones stay until their deadline", async () => {
  const { stillOpen } = await import("../src/lib/discovery.ts");
  const now = new Date("2026-12-03T00:00:00Z");
  const rec = (o: Partial<import("../src/lib/types.ts").Opportunity>, discoveredAt = "2026-12-01T00:00:00Z") =>
    ({ opportunity: { id: "x", title: "x", org: "", type: "scholarship", countries: [], levels: [], fields: [], skills: [], deadline: null, amount: "", summary: "", essayPrompt: "", documents: [], applyUrl: "", verified: "live", ...o }, discoveredAt }) as import("../src/lib/discovery.ts").DiscoveredRecord;
  assert.equal(stillOpen(rec({}), now), true);
  assert.equal(stillOpen(rec({ publishedAt: "2026-10-01T00:00:00Z" }), now), false);
  assert.equal(stillOpen(rec({}, "2026-10-20T00:00:00Z"), now), false);
  assert.equal(stillOpen(rec({ deadline: "2027-02-01", publishedAt: "2026-09-01T00:00:00Z" }), now), true);
  assert.equal(stillOpen(rec({ deadline: "2026-12-02" }), now), false);
});

test("listings for another nationality are restricted; open and Pakistani ones are not", async () => {
  const { restrictedAudience, isNewsOnly } = await import("../src/lib/extractor.ts");
  assert.deepEqual(restrictedAudience("US Embassy opens Global UGRAD scholarship applications for Cambodian students"), ["Cambodia"]);
  assert.deepEqual(restrictedAudience("Pakistan offers 500 fully funded scholarships to Bangladeshi students"), ["Bangladesh"]);
  assert.deepEqual(restrictedAudience("Tamil Nadu plans fully funded overseas study scholarship"), ["India"]);
  assert.deepEqual(restrictedAudience("Ruth First Scholarship for Southern Africans at Durham University"), ["Southern Africa"]);
  assert.deepEqual(restrictedAudience("Pakistani Students Can Apply for MBBS and BDS Scholarships in Bangladesh"), []);
  assert.deepEqual(restrictedAudience("Chevening Scholarships 2027 for international students to study in the UK"), []);
  assert.deepEqual(restrictedAudience("Young Leaders Fellowship 2027 for young changemakers worldwide"), []);
  assert.equal(isNewsOnly({ title: "Tamil Nadu plans fully funded overseas study scholarship", deadline: null, source: "Google News · fully funded" }), true);
  assert.equal(isNewsOnly({ title: "Call for applications: Google PhD Fellowship", deadline: null, source: "Google News · fellowships" }), false);
});
