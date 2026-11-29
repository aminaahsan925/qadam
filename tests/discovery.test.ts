import { test } from "node:test";
import assert from "node:assert/strict";
import { itemToOpportunity } from "../src/lib/extractor.ts";

test("extractor identifies fellowship type and a specific country", () => {
  const opp = itemToOpportunity({
    title: "Fulbright-style Pakistan fellowship 2027 — apply by December 2026",
    link: "https://example.org/listing/123",
    description: "Pakistan graduates with leadership and research skills. Deadline: December 20, 2026",
    pubDate: "",
    sourceId: "test",
    sourceName: "Test Source",
  });
  assert.equal(opp.type, "fellowship");
  assert.ok(opp.countries.includes("Pakistan"));
  assert.ok(opp.skills.includes("leadership"));
  assert.equal(opp.deadline, "2026-12-20");
  assert.equal(opp.applyUrl, "https://example.org/listing/123");
});

test("extractor defaults to scholarship when the text does not say otherwise", () => {
  const opp = itemToOpportunity({
    title: "Something generic",
    link: "https://example.org",
    description: "Students apply.",
    pubDate: "",
    sourceId: "t",
    sourceName: "T",
  });
  assert.equal(opp.type, "scholarship");
  assert.equal(opp.deadline, null);
});
