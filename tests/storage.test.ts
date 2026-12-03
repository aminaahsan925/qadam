import { test } from "node:test";
import assert from "node:assert/strict";

// A fake Upstash shared by "two serverless instances": this process (with its
// in-memory cache) and writes made straight into the store by "another instance".
process.env.KV_REST_API_URL = "https://kv.fake";
process.env.KV_REST_API_TOKEN = "t";
delete process.env.GEMINI_API_KEY;
const store = new Map<string, string>();
const sets = new Map<string, Set<string>>();
const hashes = new Map<string, Map<string, string>>();
globalThis.fetch = (async (_url: string, init: RequestInit) => {
  const [cmd, key, a, b] = JSON.parse(String(init.body)) as string[];
  const set = () => sets.get(key) ?? (sets.set(key, new Set()), sets.get(key)!);
  const hash = () => hashes.get(key) ?? (hashes.set(key, new Map()), hashes.get(key)!);
  let result: unknown = null;
  if (cmd === "GET") result = store.get(key) ?? null;
  else if (cmd === "SET") result = (store.set(key, a), "OK");
  else if (cmd === "DEL") result = (store.delete(key), sets.delete(key), hashes.delete(key), 1);
  else if (cmd === "INCR") result = (store.set(key, String(Number(store.get(key) ?? 0) + 1)), Number(store.get(key)));
  else if (cmd === "EXPIRE") result = 1;
  else if (cmd === "SADD") result = (set().add(a), 1);
  else if (cmd === "SREM") result = (set().delete(a), 1);
  else if (cmd === "SMEMBERS") result = [...set()];
  else if (cmd === "HSET") result = (hash().set(a, b), 1);
  else if (cmd === "HGET") result = hash().get(a) ?? null;
  else if (cmd === "HDEL") result = (hash().delete(a), 1);
  else if (cmd === "HGETALL") result = [...hash()].flat();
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

test("sets and hashes are single commands, so two instances never lose each other's writes", async () => {
  const { kvSAdd, kvSRem, kvSMembers, kvHSet, kvHGetAll, kvHDel, kvIncr } = await import("../src/lib/kv.ts");
  await Promise.all([kvSAdd("subs-demo", "a@x.pk"), kvSAdd("subs-demo", "b@x.pk"), kvSAdd("subs-demo", "a@x.pk")]);
  assert.deepEqual((await kvSMembers("subs-demo")).sort(), ["a@x.pk", "b@x.pk"]);
  await kvSRem("subs-demo", "a@x.pk");
  assert.deepEqual(await kvSMembers("subs-demo"), ["b@x.pk"]);

  await Promise.all([kvHSet("h-demo", "one", { n: 1 }), kvHSet("h-demo", "two", { n: 2 })]);
  assert.deepEqual(await kvHGetAll("h-demo"), { one: { n: 1 }, two: { n: 2 } });
  await kvHDel("h-demo", "one");
  assert.deepEqual(Object.keys(await kvHGetAll("h-demo")), ["two"]);

  assert.equal(await kvIncr("c-demo", 60), 1);
  assert.equal(await kvIncr("c-demo", 60), 2);
});

test("rate limits are shared through Redis, so a fresh instance gets no fresh allowance", async () => {
  const { rateLimit } = await import("../src/lib/ratelimit.ts");
  const now = Date.UTC(2026, 11, 3, 10, 0, 0);
  assert.equal((await rateLimit("chat:x@y.pk", 2, 60_000, now)).ok, true);
  assert.equal((await rateLimit("chat:x@y.pk", 2, 60_000, now + 1)).ok, true);
  (globalThis as { __qadamRate?: Map<string, number[]> }).__qadamRate?.clear(); // "another instance" with an empty memory
  const third = await rateLimit("chat:x@y.pk", 2, 60_000, now + 2);
  assert.equal(third.ok, false);
  assert.ok(third.retryAfterSec > 0 && third.retryAfterSec <= 60);
});

test("shared posts stay hidden until approved, count each student once, and three reports hide them", async () => {
  const { addShared, readCommunity, readAllShared, moderateShared, reportShared } = await import("../src/lib/community.ts");
  const now = new Date("2026-12-03T00:00:00Z");
  const opp = { ...OPPORTUNITIES[0], id: "shared-abc", title: "Test Shared Scholarship 2027", org: "Test Org", verified: "shared" as const, deadline: null, applyUrl: "https://official.example/apply" };
  await addShared(opp, "a@x.pk", now);
  const again = await addShared({ ...opp, applyUrl: "https://bit.ly/scam", deadline: "2027-01-01" }, "a@x.pk", now);
  assert.equal(again.shares, 1, "the same student sharing twice counts once");
  assert.equal(again.opportunity.applyUrl, "https://official.example/apply", "a later share never replaces the apply link");
  assert.equal((await readCommunity(now)).length, 0, "pending posts are not shown to anyone");
  assert.equal((await readAllShared(now))[0].status, "pending");

  await moderateShared("shared-abc", "approve", "admin@x.pk", now);
  assert.equal((await readCommunity(now)).length, 1);
  for (const who of ["r1@x.pk", "r2@x.pk", "r2@x.pk"]) await reportShared("shared-abc", who);
  assert.equal((await readCommunity(now)).length, 1, "two different reporters are not enough");
  assert.equal((await reportShared("shared-abc", "r3@x.pk")).hidden, true);
  assert.equal((await readCommunity(now)).length, 0);
  const raw = JSON.stringify([...hashes.entries()].map(([k, v]) => [k, [...v]])) + JSON.stringify([...sets.entries()].map(([k, v]) => [k, [...v]]));
  assert.ok(!raw.includes("a@x.pk") && !raw.includes("r1@x.pk"), "no email address is stored");
});

test("community posts saved before moderation existed come back as pending", async () => {
  const { readCommunity, readAllShared } = await import("../src/lib/community.ts");
  const now = new Date("2026-12-03T00:00:00Z");
  const old = { opportunity: { ...OPPORTUNITIES[1], id: "shared-old", verified: "shared", deadline: null }, firstSharedAt: now.toISOString(), lastSharedAt: now.toISOString(), shares: 4 };
  store.set("community", JSON.stringify([old]));
  assert.ok(!(await readCommunity(now)).some((r) => r.opportunity.id === "shared-old"));
  assert.equal((await readAllShared(now)).find((r) => r.opportunity.id === "shared-old")?.status, "pending");
  assert.equal(store.has("community"), false, "the old array is migrated once");
});

test("deleting an account removes its records, unsubscribes it and ends every session", async () => {
  const { deleteAccount, exportAccount } = await import("../src/lib/account.ts");
  const { makeSession, validSession, sessionEpoch } = await import("../src/lib/session.ts");
  const email = "zara@qadam-students.pk";
  const now = new Date("2026-11-29T00:00:00Z");
  store.set(`profile:${email}`, JSON.stringify({ email, updatedAt: "x", profile: DEMO_PROFILE }));
  await saveContact({ email, name: "Zara", emailOn: true, whatsappOn: false, language: "en", consentAt: "x", updatedAt: "x" });
  await runAutoApply({ owner: email, profile: DEMO_PROFILE, now, opportunities: OPPORTUNITIES });
  const session = makeSession(email, "Zara", "email", { ep: await sessionEpoch(email) });
  assert.ok(await validSession(session));

  const exported = await exportAccount(email);
  assert.ok(exported.profile && exported.reminders && exported.applications);

  await deleteAccount(email);
  for (const k of [`profile:${email}`, `contact:${email}`, `queue:${email}`]) assert.equal(store.has(k), false, k);
  assert.ok(!JSON.parse(store.get("subscribers") ?? "[]").includes(email));
  assert.equal(await validSession(session), null, "the old session no longer works");
});
