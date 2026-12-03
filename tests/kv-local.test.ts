import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

// Local development: no Upstash, a JSON file per key. Concurrent writes in one process must not clobber each other.
delete process.env.KV_REST_API_URL;
delete process.env.UPSTASH_REDIS_REST_URL;
process.env.QADAM_DATA_DIR = mkdtempSync(path.join(tmpdir(), "qadam-kv-"));
const { kvSAdd, kvSMembers, kvHSet, kvHGetAll, kvIncr } = await import("../src/lib/kv.ts");

test("local sets, hashes and counters survive concurrent writes", async () => {
  await Promise.all(Array.from({ length: 20 }, (_, i) => kvSAdd("subs", `s${i}@x.pk`)));
  assert.equal((await kvSMembers("subs")).length, 20);
  await Promise.all(Array.from({ length: 10 }, (_, i) => kvHSet("posts", `p${i}`, { i })));
  assert.equal(Object.keys(await kvHGetAll("posts")).length, 10);
  const counts = await Promise.all(Array.from({ length: 5 }, () => kvIncr("hits", 60)));
  assert.deepEqual(counts.sort(), [1, 2, 3, 4, 5]);
});
