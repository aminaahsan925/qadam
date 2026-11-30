import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { runAutoApply, readQueue, markSubmitted, buildQueueZip } from "../src/lib/autoapply.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";

process.env.QADAM_DATA_DIR = mkdtempSync(path.join(tmpdir(), "qadam-queue-"));
delete process.env.GEMINI_API_KEY;
delete process.env.ANTHROPIC_API_KEY;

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

test("status updates persist and the zip contains one PDF per prepared pack", async () => {
  const q = await readQueue("a@test.com");
  const after = await markSubmitted("a@test.com", q.records[0].id, "submitted");
  assert.equal(after.records[0].status, "submitted");
  const JSZip = (await import("jszip")).default;
  const zip = await JSZip.loadAsync(await buildQueueZip({ owner: "a@test.com", profile: DEMO_PROFILE, now }));
  const pdfs = Object.keys(zip.files).filter((f) => f.endsWith(".pdf"));
  assert.ok(pdfs.length >= 1 && pdfs.length <= q.records.length);
  assert.ok(zip.files["README.md"]);
});
