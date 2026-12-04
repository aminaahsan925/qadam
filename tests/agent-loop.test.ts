import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

process.env.QADAM_DATA_DIR = mkdtempSync(path.join(tmpdir(), "qadam-agent-"));
process.env.GEMINI_API_KEY = "test-key";
delete process.env.KV_REST_API_URL;
// Unit tests never touch the network: anything not given a scripted fetch gets a 500 (Gemini "busy").
globalThis.fetch = (async () => new Response('{"error":{"message":"busy"}}', { status: 500 })) as unknown as typeof fetch;

const { runAgent } = await import("../src/lib/agent/loop.ts");
const { readMemory } = await import("../src/lib/agent/memory.ts");
const { scanText, linkSignals, knownProgramme, verifyOpportunity, newsSearch } = await import("../src/lib/verify.ts");
const { runDailyAgent } = await import("../src/lib/agent/daily.ts");
const { saveContact } = await import("../src/lib/reminders.ts");
const { kvSet } = await import("../src/lib/kv.ts");
const makeSession = (email: string, name: string, provider: "email" | "google") => ({ email, name, provider, signedUpAt: "2026-11-01T00:00:00Z" });
const { OPPORTUNITIES } = await import("../src/lib/opportunities.ts");
const { DEMO_PROFILE } = await import("../src/lib/store.ts");
import type { AgentEvent } from "../src/lib/agent/tools.ts";

const now = new Date("2026-12-02T09:00:00Z");
const profile = { ...DEMO_PROFILE, name: "Ayesha Khan", level: "bachelor" as const, field: "Software Engineering", cgpa: 3.55, gradYear: 2026, city: "Multan", country: "Pakistan", financialNeed: true, language: "roman" as const };

/**
 * A scripted Gemini: step 1 searches (with a Gemini-3-style thought signature),
 * step 2 plans for the first result it was given, step 3 answers. Anything that
 * isn't an agent turn (the planner's own Gemini call) gets a 500, so features
 * fall back to their rules versions.
 */
function scriptedGemini() {
  const bodies: Record<string, unknown>[] = [];
  const fake = (async (_url: string, init: RequestInit) => {
    const body = JSON.parse(String(init.body));
    if (!body.tools && !body.messages?.some((m: { role: string }) => m.role === "tool")) return new Response('{"error":{"message":"busy"}}', { status: 500 });
    bodies.push(body);
    const tools = body.messages.filter((m: { role: string }) => m.role === "tool");
    const reply = (message: unknown) => new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
    if (tools.length === 0) {
      return reply({ role: "assistant", tool_calls: [{ id: "c1", type: "function", function: { name: "search_opportunities", arguments: JSON.stringify({ query: "scholarship" }) }, extra_content: { google: { thought_signature: "SIG-1" } } }] });
    }
    if (tools.length === 1) {
      const first = JSON.parse(tools[0].content).results?.[0]?.id ?? "daad-germany";
      return reply({ role: "assistant", tool_calls: [{ id: "c2", type: "function", function: { name: "make_plan", arguments: JSON.stringify({ id: first }) } }, { id: "c3", type: "function", function: { name: "remember", arguments: JSON.stringify({ note: "Can't afford fees" }) } }] });
    }
    return reply({ role: "assistant", content: "Ayesha, maine **DAAD** dhoonda aur plan bana diya." });
  }) as unknown as typeof fetch;
  return { fake, bodies };
}

test("the agent chooses tools step by step, runs them, and answers with what it did", async () => {
  const { fake, bodies } = scriptedGemini();
  const events: AgentEvent[] = [];
  const session = makeSession("ayesha@qadam-students.pk", "Ayesha Khan", "email");
  const r = await runAgent({
    ctx: { session, profile, lang: "roman", now, origin: "https://qadam.test", opportunities: [...OPPORTUNITIES], by: "chat", emit: (e) => events.push(e), fetchImpl: fake },
    messages: [{ role: "user", content: "Germany mein fully funded masters dhoondo aur plan bana do" }],
  });
  assert.equal(r.steps, 3, "search, then plan + remember in parallel");
  assert.match(r.reply, /plan bana diya/);
  const done = events.filter((e) => e.type === "step" && e.status === "done").map((e) => (e as { tool: string }).tool);
  assert.deepEqual(done.sort(), ["make_plan", "remember", "search_opportunities"]);
  assert.ok(events.some((e) => e.type === "card" && e.kind === "opportunities"));
  assert.ok(events.some((e) => e.type === "card" && e.kind === "plan"));
  assert.equal(events.at(-1)?.type, "done");
  // Gemini 3's thought signature must come back unchanged on the next step, on the same model.
  assert.match(JSON.stringify(bodies[1].messages), /SIG-1/);
  assert.equal(bodies[1].model, bodies[0].model);
  const mem = await readMemory("ayesha@qadam-students.pk");
  assert.ok(mem.notes.some((n) => /afford/.test(n.text)));
  assert.ok(mem.actions.some((a) => a.kind === "plan"));
});

test("a tool error goes back to the model instead of crashing the run", async () => {
  let step = 0;
  const fake = (async () => {
    step += 1;
    const message = step === 1
      ? { role: "assistant", tool_calls: [{ id: "x", type: "function", function: { name: "check_eligibility", arguments: '{"id":"no-such-thing"}' } }] }
      : { role: "assistant", content: "I couldn't find that one." };
    return new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const events: AgentEvent[] = [];
  const r = await runAgent({ ctx: { session: makeSession("b@qadam-students.pk", "B", "email"), profile, lang: "en", now, origin: "", opportunities: [...OPPORTUNITIES], by: "chat", emit: (e) => events.push(e), fetchImpl: fake }, messages: [{ role: "user", content: "check foo" }] });
  assert.ok(events.some((e) => e.type === "step" && e.status === "failed"));
  assert.match(r.reply, /couldn't find/);
});

test("with Gemini unreachable on the first step, the offline advisor still answers", async () => {
  const fake = (async () => new Response('{"error":{"message":"down"}}', { status: 503 })) as unknown as typeof fetch;
  const events: AgentEvent[] = [];
  const r = await runAgent({ ctx: { session: makeSession("c@qadam-students.pk", "C", "email"), profile, lang: "en", now, origin: "", opportunities: [...OPPORTUNITIES], by: "chat", emit: (e) => events.push(e), fetchImpl: fake }, messages: [{ role: "user", content: "Which deadlines are closing soonest?" }] });
  assert.equal(r.model, "offline");
  assert.ok(r.reply.length > 20);
});

test("fact-checker: scam patterns are caught, honest wording isn't", () => {
  const scam = scanText("100% selection guaranteed! Pay Rs 3,000 processing fee via JazzCash. Send CNIC copy on WhatsApp 0301-2345678. Contact globalaid.scholarship@gmail.com");
  assert.ok(scam.filter((s) => s.kind === "bad").length >= 4, JSON.stringify(scam));
  assert.equal(scanText("No application fee. Fully funded: tuition fee, stipend and flights covered.").filter((s) => s.kind === "bad").length, 0);
  assert.equal(linkSignals("https://www.daad.de/en/epos").trusted, true);
  assert.equal(linkSignals("https://hec.gov.pk/english/scholarships").trusted, true);
  assert.equal(linkSignals("https://bit.ly/3xYz").signals[0].kind, "bad");
  assert.equal(linkSignals("https://free-scholarship.blogspot.com/apply").signals[0].kind, "bad");
  assert.equal(linkSignals("https://www.scholars4dev.com/123/x").aggregator, true);
  assert.equal(knownProgramme({ title: "Chevening Scholarships 2027", org: "UK Government" })?.id, "chevening");
});

test("fact-checker verdicts (offline): a fee scam is fake, a known programme on its own site is verified", async () => {
  delete process.env.GEMINI_API_KEY;
  const page = (async () => new Response("<html><head><title>Chevening Scholarships</title></head><body>Chevening Scholarships are the UK government's international awards programme. Apply online.</body></html>", { status: 200, headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
  const fake = await verifyOpportunity({ opp: { title: "Global Excellence Scholarship 2027", org: "", applyUrl: "", deadline: null, amount: "" }, postText: "100% selection guaranteed. Pay Rs 3000 processing fee on JazzCash, WhatsApp 0301-2345678", now, lang: "roman" });
  assert.equal(fake.verdict, "fake");
  assert.match(fake.summary, /fraud/i);
  // A fake public address, so the test doesn't depend on DNS working where it runs.
  const resolve = (async () => [{ address: "93.184.216.34", family: 4 }]) as unknown as Parameters<typeof verifyOpportunity>[0]["resolve"];
  const real = await verifyOpportunity({ opp: { title: "Chevening Scholarships 2027", org: "UK Government", applyUrl: "https://www.chevening.org/scholarships/", deadline: null, amount: "" }, now, fetchImpl: page, resolve });
  assert.ok(["verified", "likely_real"].includes(real.verdict), `${real.verdict} ${real.score}`);
  assert.ok(real.steps.some((s) => s.id === "page" && s.status === "done"));
  process.env.GEMINI_API_KEY = "test-key";
});

test("fact-checker never approves an unproven post: a made-up scholarship with a dead link is not positive", async () => {
  delete process.env.GEMINI_API_KEY;
  const dead = (async () => new Response("Not found", { status: 404 })) as unknown as typeof fetch;
  const nicePage = (async () => new Response("<html><head><title>Bright Future Scholarship</title></head><body>Bright Future Scholarship for students. Fully funded. Apply now.</body></html>", { status: 200, headers: { "content-type": "text/html" } })) as unknown as typeof fetch;
  const opp = { title: "Bright Future International Scholarship 2027", org: "Bright Future Foundation", applyUrl: "https://brightfuture-foundation.org/apply", deadline: "2027-03-01", amount: "Fully funded" };
  const v404 = await verifyOpportunity({ opp, postText: "Fully funded scholarship for Pakistani students. Apply before 1 March.", now, fetchImpl: dead, search: false });
  assert.ok(!["verified", "likely_real"].includes(v404.verdict), `dead link gave ${v404.verdict} ${v404.score}`);
  assert.ok(v404.signals.some((x) => x.kind === "bad" && /dead|doesn't open/.test(x.text)));
  // A page that exists but on an unknown domain, with no independent confirmation, is still not "real".
  const vUnproven = await verifyOpportunity({ opp, now, fetchImpl: nicePage, search: false });
  assert.ok(!["verified", "likely_real"].includes(vUnproven.verdict), `unproven gave ${vUnproven.verdict} ${vUnproven.score}`);
  process.env.GEMINI_API_KEY = "test-key";
});

test("daily agent: acts on new strong matches once, logs it, and messages only opted-in, confirmed students", async () => {
  delete process.env.GEMINI_API_KEY;
  process.env.BREVO_API_KEY = "k";
  process.env.REMINDER_FROM_EMAIL = "qadam@gmail.com";
  const email = "hina@qadam-students.pk";
  await kvSet(`profile:${email}`, { email, updatedAt: now.toISOString(), profile });
  const sent: string[] = [];
  const origFetch = globalThis.fetch;
  globalThis.fetch = (async (url: string) => {
    sent.push(String(url));
    return new Response("{}", { status: 201 });
  }) as unknown as typeof fetch;
  try {
    // Not opted in: acts and logs, but sends nothing.
    const first = await runDailyAgent(email, { now, opportunities: OPPORTUNITIES });
    assert.ok(first.acted.length >= 1 && first.acted.length <= 2, `acted ${first.acted.length}`);
    assert.ok(first.acted.every((a) => a.kind === "found" && a.by === "daily"));
    assert.match(first.message ?? "", /Assalam o alaikum Ayesha/);
    assert.equal(sent.length, 0);
    // The same matches are never acted on twice.
    const again = await runDailyAgent(email, { now, opportunities: OPPORTUNITIES });
    assert.ok(!again.acted.some((a) => first.acted.some((f) => f.oppId === a.oppId)));
    // Opted in + confirmed → one email the next day.
    await saveContact({ email, name: "Ayesha Khan", emailOn: true, whatsappOn: false, language: "roman", consentAt: "x", updatedAt: "x", emailVerifiedAt: "x" });
    const next = await runDailyAgent(email, { now: new Date("2026-12-03T09:00:00Z"), opportunities: OPPORTUNITIES });
    if (next.acted.length) {
      assert.ok(next.sent.some((s) => s.channel === "email" && s.status === "sent"));
      assert.ok(sent.some((u) => u.includes("brevo")));
    }
    const mem = await readMemory(email);
    assert.ok(mem.actions.filter((a) => a.by === "daily").length >= first.acted.length);
  } finally {
    globalThis.fetch = origFetch;
    for (const k of ["BREVO_API_KEY", "REMINDER_FROM_EMAIL"]) delete process.env[k];
    process.env.GEMINI_API_KEY = "test-key";
  }
});

test("a post to check is always fact-checked, even if the model tries to answer straight away", async () => {
  const bodies: string[] = [];
  const fake = (async (_u: string, init: RequestInit) => {
    const body = String(init.body);
    if (!body.includes('"tool_choice"') && !body.includes("fact-checker ran")) return new Response('{"error":{"message":"busy"}}', { status: 500 }); // search / judge: fall back to rules
    bodies.push(body);
    const content = bodies.length === 1 ? "Looks fake to me." : "Yeh scam hai: fee maangna fraud ki nishani hai.";
    return new Response(JSON.stringify({ choices: [{ message: { role: "assistant", content } }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const events: AgentEvent[] = [];
  const r = await runAgent({ ctx: { session: makeSession("d@qadam-students.pk", "D", "email"), profile, lang: "roman", now, origin: "", opportunities: [...OPPORTUNITIES], by: "chat", emit: (e) => events.push(e), fetchImpl: fake }, messages: [{ role: "user", content: "Is this real? Pay Rs 3,000 processing fee via JazzCash for 100% guaranteed Canada scholarship, WhatsApp 0301-2345678" }] });
  const trust = events.find((e) => e.type === "card" && e.kind === "trust") as { check: { verdict: string } } | undefined;
  assert.ok(trust, "trust card shown");
  assert.ok(["fake", "suspicious"].includes(trust!.check.verdict), trust!.check.verdict);
  assert.match(bodies[1], /fact-checker ran/);
  assert.match(r.reply, /scam/);
});

test("Google News fallback: coverage and scam warnings that actually name the programme", async () => {
  const rss = (titles: string[]) => `<?xml version="1.0"?><rss><channel>${titles.map((t, i) => `<item><title>${t}</title><link>https://news.example/${i}</link></item>`).join("")}</channel></rss>`;
  const fake = (async (url: string) => {
    const q = decodeURIComponent(new URL(url).searchParams.get("q") ?? "");
    const titles = q.includes("scam")
      ? ["Beware: fake Punjab Laptop Scheme scam asks students for fees - Dawn", "Crypto scam busted - Geo"]
      : ["Punjab Laptop Scheme phase 3 announced - Dawn", "Cricket: Pakistan win - Geo"];
    return new Response(rss(titles), { status: 200 });
  }) as unknown as typeof fetch;
  const r = await newsSearch("Punjab Laptop Scheme 2027", { fetchImpl: fake });
  assert.equal(r.articles.length, 1);
  assert.equal(r.warnings.length, 1);
  assert.match(r.warnings[0].title, /fake Punjab Laptop/);
});

test("asked for a plan, the agent makes one for the best match even if the model stops after searching", async () => {
  let n = 0;
  const fake = (async (_u: string, init: RequestInit) => {
    const body = String(init.body);
    if (!body.includes('"tool_choice"') && !body.includes("prepared the plan")) return new Response('{"error":{"message":"busy"}}', { status: 500 });
    n += 1;
    const message = n === 1
      ? { role: "assistant", tool_calls: [{ id: "s1", type: "function", function: { name: "search_opportunities", arguments: '{"query":"scholarship"}' } }] }
      : { role: "assistant", content: n === 2 ? "I found some options." : "Found it and your plan is ready." };
    return new Response(JSON.stringify({ choices: [{ message }] }), { status: 200 });
  }) as unknown as typeof fetch;
  const events: AgentEvent[] = [];
  const r = await runAgent({ ctx: { session: makeSession("e@qadam-students.pk", "E", "email"), profile, lang: "en", now, origin: "", opportunities: [...OPPORTUNITIES], by: "chat", emit: (e) => events.push(e), fetchImpl: fake }, messages: [{ role: "user", content: "Find me a scholarship and make a plan for it" }] });
  assert.ok(events.some((e) => e.type === "card" && e.kind === "plan"), "plan card");
  assert.match(r.reply, /plan is ready/);
});

test("Gemini down + a scam question: the fact-checker answers, never a random match", async () => {
  const fake = (async () => new Response('{"error":{"message":"down"}}', { status: 503 })) as unknown as typeof fetch;
  const events: AgentEvent[] = [];
  const r = await runAgent({ ctx: { session: makeSession("f@qadam-students.pk", "F", "email"), profile, lang: "en", now, origin: "", opportunities: [...OPPORTUNITIES], by: "chat", emit: (e) => events.push(e), fetchImpl: fake }, messages: [{ role: "user", content: "Is this real? Pay Rs 3,000 processing fee via JazzCash for 100% guaranteed Canada scholarship, WhatsApp 0301-2345678" }] });
  const trust = events.find((e) => e.type === "card" && e.kind === "trust") as { check: { verdict: string } } | undefined;
  assert.equal(r.model, "offline");
  assert.ok(trust && ["fake", "suspicious"].includes(trust.check.verdict), trust?.check.verdict);
  assert.doesNotMatch(r.reply, /Fit \d+\/100/);
});
