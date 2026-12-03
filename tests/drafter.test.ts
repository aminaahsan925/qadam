import { test } from "node:test";
import assert from "node:assert/strict";
import { statementOutline, buildPack } from "../src/lib/drafter.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";

test("the statement plan places the student's own facts and leaves the writing to them", () => {
  const opp = OPPORTUNITIES.find((o) => o.id === "chevening")!;
  const s = statementOutline(DEMO_PROFILE, opp);
  assert.match(s, /donation-tracking/);
  assert.match(s, /Computer Science/);
  assert.match(s, /3\.40/);
  assert.match(s, /^1\. /m);
  assert.match(s, /Write it yourself/);
  assert.doesNotMatch(s, /\bI (am|would|have)\b/, "no ready-made first-person sentences");
});

test("buildPack flags documents as ready when the profile has the needed asset", () => {
  const opp = OPPORTUNITIES.find((o) => o.id === "chevening")!;
  const pack = buildPack({ ...DEMO_PROFILE, cvText: "CV body" }, opp, new Date("2026-11-29T00:00:00Z"));
  assert.ok(pack.documents.some((d) => /cv/i.test(d.name) && d.status === "ready"));
  assert.ok(pack.documents.some((d) => d.status === "upload needed"));
  assert.equal(pack.generatedBy, "template");
});
