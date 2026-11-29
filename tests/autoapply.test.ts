import { test } from "node:test";
import assert from "node:assert/strict";
import { promises as fs } from "node:fs";
import path from "node:path";
import { runAutoApply, readQueue } from "../src/lib/autoapply.ts";

const QUEUE = path.join(process.cwd(), "data", "queue.json");

test("auto-apply queues eligible matches at or above the threshold", async () => {
  try { await fs.unlink(QUEUE); } catch {}
  const first = await runAutoApply(new Date("2026-11-29T00:00:00Z"));
  assert.ok(first.prepared >= 3, `expected at least 3 prepared, got ${first.prepared}`);
  const queue = await readQueue();
  assert.equal(queue.records.length, first.prepared);
  for (const r of queue.records) assert.ok(r.score >= queue.threshold);
  // Running again is idempotent.
  const second = await runAutoApply(new Date("2026-11-29T01:00:00Z"));
  assert.equal(second.prepared, 0);
  await fs.unlink(QUEUE).catch(() => {});
});
