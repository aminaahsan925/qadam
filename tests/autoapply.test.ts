import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runAutoApply, readQueue, markSubmitted } from "../src/lib/autoapply.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";

process.env.QADAM_DATA_DIR = mkdtempSync(path.join(tmpdir(), "qadam-queue-"));
delete process.env.GEMINI_API_KEY;

const now = new Date("2026-11-29T00:00:00Z");

test("auto-apply queues eligible matches at or above the threshold, idempotently", async () => {
  const first = await runAutoApply({ owner: "a@test.com", profile: DEMO_PROFILE, now, opportunities: OPPORTUNITIES });
  assert.ok(first.prepared >= 3, `expected at least 3 prepared, got ${first.prepared}`);
  const queue = await readQueue("a@test.com");
  assert.equal(queue.records.length, first.prepared);
  for (const r of queue.records) assert.ok(r.score >= queue.threshold);
  const second = await runAutoApply({ owner: "a@test.com", profile: DEMO_PROFILE, now: new Date("2026-11-29T01:00:00Z"), opportunities: OPPORTUNITIES });
  assert.equal(second.prepared, 0);
});

test("queues are per student", async () => {
  await runAutoApply({ owner: "a@test.com", profile: DEMO_PROFILE, now, opportunities: OPPORTUNITIES });
  assert.equal((await readQueue("someone-else@test.com")).records.length, 0);
});

test("status updates persist", async () => {
  const q = await readQueue("a@test.com");
  const after = await markSubmitted("a@test.com", q.records[0].id, "submitted");
  assert.equal(after.records[0].status, "submitted");
});

test("after submitting, an application moves through interview to a result and keeps its submit date", async () => {
  const q = await readQueue("a@test.com");
  const id = q.records[0].id;
  const sub = (await markSubmitted("a@test.com", id, "submitted", undefined, new Date("2026-12-01T00:00:00Z"))).records.find((r) => r.id === id)!;
  const iv = (await markSubmitted("a@test.com", id, "interview", undefined, new Date("2026-12-20T00:00:00Z"))).records.find((r) => r.id === id)!;
  assert.equal(iv.status, "interview");
  assert.equal(iv.submittedAt, sub.submittedAt);
  const back = (await markSubmitted("a@test.com", id, "prepared")).records.find((r) => r.id === id)!;
  assert.equal(back.submittedAt, undefined);
  const bogus = await markSubmitted("a@test.com", id, "hired" as never);
  assert.equal(bogus.records.find((r) => r.id === id)!.status, "prepared");
});
