import { test } from "node:test";
import assert from "node:assert/strict";
import { templateStatement, buildPack } from "../src/lib/drafter.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";

test("statement quotes the student's own achievement without inventing new facts", () => {
  const opp = OPPORTUNITIES.find((o) => o.id === "chevening")!;
  const s = templateStatement(DEMO_PROFILE, opp);
  assert.match(s, /donation-tracking/);
  assert.match(s, /Computer Science/);
  assert.match(s, /3\.40/);
  assert.doesNotMatch(s, /\[.*\]/);
});

test("buildPack flags documents as ready when the profile has the needed asset", () => {
  const opp = OPPORTUNITIES.find((o) => o.id === "chevening")!;
  const pack = buildPack({ ...DEMO_PROFILE, cvText: "CV body" }, opp, new Date("2026-11-29T00:00:00Z"));
  assert.ok(pack.documents.some((d) => /cv/i.test(d.name) && d.status === "ready"));
  assert.ok(pack.documents.some((d) => d.status === "upload needed"));
  assert.equal(pack.generatedBy, "template");
});
