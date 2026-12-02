import { test } from "node:test";
import assert from "node:assert/strict";

// A fake Upstash shared by "two serverless instances": this process (with its
// in-memory cache) and writes made straight into the store by "another instance".
process.env.KV_REST_API_URL = "https://kv.fake";
process.env.KV_REST_API_TOKEN = "t";
delete process.env.GEMINI_API_KEY;
const store = new Map<string, string>();
globalThis.fetch = (async (_url: string, init: RequestInit) => {
  const [cmd, key, value] = JSON.parse(String(init.body)) as string[];
  const result = cmd === "GET" ? (store.get(key) ?? null) : cmd === "SET" ? (store.set(key, value), "OK") : cmd === "DEL" ? (store.delete(key), 1) : null;
  return new Response(JSON.stringify({ result }), { status: 200 });
}) as unknown as typeof fetch;

const { runAutoApply, readQueue } = await import("../src/lib/autoapply.ts");
const { saveContact, readContact } = await import("../src/lib/reminders.ts");
const { OPPORTUNITIES } = await import("../src/lib/opportunities.ts");
const { DEMO_PROFILE } = await import("../src/lib/store.ts");

test("a queue rebuild never undoes a 'submitted' made on another instance seconds earlier", async () => {
  const owner = "ayesha@qadam-students.pk";
  const now = new Date("2026-11-29T00:00:00Z");
  await runAutoApply({ owner, profile: DEMO_PROFILE, now, opportunities: OPPORTUNITIES }); // this instance now caches the queue
  const target = (await readQueue(owner)).records[0].id;

  // Another instance records "I submitted it".
  const shared = JSON.parse(store.get(`queue:${owner}`)!);
  shared.records.find((r: { id: string }) => r.id === target).status = "submitted";
  store.set(`queue:${owner}`, JSON.stringify(shared));

  // This instance rebuilds the queue (e.g. the feed saw new listings) within the cache window.
  await runAutoApply({ owner, profile: DEMO_PROFILE, now, opportunities: OPPORTUNITIES });
  const after = JSON.parse(store.get(`queue:${owner}`)!);
  assert.equal(after.records.find((r: { id: string }) => r.id === target).status, "submitted");
});

test("contact changes from another instance are seen immediately", async () => {
  const c = { email: "hina@qadam-students.pk", name: "Hina", emailOn: true, whatsappOn: false, language: "en" as const, consentAt: "x", updatedAt: "x" };
  await saveContact(c);
  assert.equal((await readContact(c.email))?.emailVerifiedAt, undefined);
  store.set(`contact:${c.email}`, JSON.stringify({ ...c, emailVerifiedAt: "2026-12-01T00:00:00Z" })); // confirmed via a link served elsewhere
  assert.equal((await readContact(c.email))?.emailVerifiedAt, "2026-12-01T00:00:00Z");
});
