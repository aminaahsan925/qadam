import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { normalizePhone, buildDigest, saveContact, readContact, unsubscribeToken, unsubscribe, deliver, isTestAccount, confirmToken, confirmEmail, sendConfirmation, type Contact } from "../src/lib/reminders.ts";
import { waParam } from "../src/lib/notify.ts";
import { markSubmitted, readQueue } from "../src/lib/autoapply.ts";
import { rankFeed } from "../src/lib/matcher.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";

process.env.QADAM_DATA_DIR = mkdtempSync(path.join(tmpdir(), "qadam-rem-"));
const contact: Contact = { email: "sana@qadam-students.pk", name: "Sana Tariq", phone: "923001234567", emailOn: true, whatsappOn: true, language: "roman", consentAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", emailVerifiedAt: "2026-12-01T00:05:00Z" };

test("Pakistani and international numbers normalise; junk is rejected", () => {
  assert.equal(normalizePhone("0300-1234567"), "923001234567");
  assert.equal(normalizePhone("+92 300 1234567"), "923001234567");
  assert.equal(normalizePhone("3001234567"), "923001234567");
  assert.equal(normalizePhone("0092 321 7654321"), "923217654321");
  assert.equal(normalizePhone("+44 7911 123456"), "447911123456");
  assert.equal(normalizePhone("12345"), null);
  assert.equal(normalizePhone("+92 42 1234567"), null, "landlines can't receive WhatsApp reminders");
});

// A fixed deadline, so the test doesn't depend on the real programme's current cycle.
const chev = { ...OPPORTUNITIES.find((o) => o.id === "chevening")!, deadline: "2026-12-31" };
const LISTINGS = [chev, ...OPPORTUNITIES.filter((o) => o.id !== chev.id)];
const digestOn = (day: string, opts: { submitted?: string[]; test?: boolean; newIds?: string[]; reminded?: Record<string, number> } = {}) =>
  buildDigest({
    profile: { ...DEMO_PROFILE, name: "Sana Tariq", language: "roman" },
    matches: rankFeed(DEMO_PROFILE, LISTINGS, new Date(`${day}T06:00:00Z`)),
    submittedIds: new Set(opts.submitted ?? []),
    newIds: new Set(opts.newIds ?? []),
    now: new Date(`${day}T06:00:00Z`),
    appUrl: "https://qadam.example",
    unsubscribeUrl: "https://qadam.example/api/reminders/unsubscribe?t=x",
    test: opts.test,
    reminded: opts.reminded,
  });

test("deadline reminders fire within 7, 3 and 1 days out, in the student's language", () => {
  for (const [day, days] of [["2026-12-24", 7], ["2026-12-28", 3], ["2026-12-30", 1]] as const) {
    const d = digestOn(day);
    const item = d?.items.find((i) => i.title === chev.title);
    assert.ok(item, `Chevening reminder on ${day}`);
    assert.equal(item!.daysLeft, days);
    assert.match(d!.text, /Assalam o alaikum Sana!/);
    assert.match(d!.text, days === 1 ? /KAL band ho raha hai/ : new RegExp(`${days} din baqi`));
    assert.match(d!.html, /unsubscribe/);
  }
  assert.ok(!digestOn("2026-12-26", { reminded: { [chev.id]: 7 } })?.items.some((i) => i.title === chev.title), "no second reminder 5 days out");
  assert.ok(digestOn("2026-12-26")?.items.some((i) => i.title === chev.title), "a missed 7-day reminder is caught up at 5 days");
  assert.equal(digestOn("2026-12-26")?.reminded[chev.id], 7);
  assert.ok(!digestOn("2026-12-30", { reminded: { [chev.id]: 1 } })?.items.some((i) => i.title === chev.title), "never twice for the same threshold");
});

test("submitted applications are never reminded", () => {
  assert.ok(!digestOn("2026-12-28", { submitted: [chev.id] })?.items.some((i) => i.title === chev.title));
});

test("quiet days send nothing, Mondays send a weekly top-3, test mode always previews", () => {
  // 2027-06-08 is a Tuesday with no deadline exactly 1/3/7 days out for the demo profile.
  const tuesday = digestOn("2027-06-08");
  assert.equal(tuesday === null || tuesday.reason !== "weekly", true);
  const monday = digestOn("2027-06-07");
  assert.ok(monday && monday.items.length > 0 && monday.items.length <= 5);
  const preview = digestOn("2027-06-08", { test: true });
  assert.ok(preview && preview.items.length > 0);
});

test("delivery: Brevo email and a WhatsApp template with clean parameters", async () => {
  process.env.BREVO_API_KEY = "brevo-key";
  process.env.REMINDER_FROM_EMAIL = "qadam.app@gmail.com";
  process.env.WHATSAPP_TOKEN = "wa-token";
  process.env.WHATSAPP_PHONE_ID = "123456";
  process.env.WHATSAPP_TEMPLATE = "qadam_reminder";
  process.env.WHATSAPP_ENABLED = "1";
  const calls: { url: string; headers: Record<string, string>; body: Record<string, any> }[] = [];
  const fake = (async (url: string, init: RequestInit) => {
    calls.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return new Response("{}", { status: 201 });
  }) as unknown as typeof fetch;
  const d = digestOn("2026-12-28")!;
  const results = await deliver(contact, d, fake);
  assert.deepEqual(results.map((r) => r.status), ["sent", "sent"]);
  const [email, wa] = calls;
  assert.equal(email.url, "https://api.brevo.com/v3/smtp/email");
  assert.equal(email.headers["api-key"], "brevo-key");
  assert.equal(email.body.sender.email, "qadam.app@gmail.com");
  assert.equal(email.body.to[0].email, "sana@qadam-students.pk");
  assert.match(email.body.headers["List-Unsubscribe"], /unsubscribe/);
  assert.match(wa.url, /graph\.facebook\.com\/v\d+\.\d+\/123456\/messages$/);
  assert.equal(wa.headers.authorization, "Bearer wa-token");
  assert.equal(wa.body.to, "923001234567");
  assert.equal(wa.body.template.name, "qadam_reminder");
  const params = wa.body.template.components[0].parameters.map((p: { text: string }) => p.text);
  assert.equal(params[0], "Sana");
  assert.ok(params.every((t: string) => !/[\n\t]| {5}/.test(t)), "WhatsApp template params have no newlines/tabs");
  for (const k of ["BREVO_API_KEY", "REMINDER_FROM_EMAIL", "WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID", "WHATSAPP_TEMPLATE", "WHATSAPP_ENABLED"]) delete process.env[k];
  const off = await deliver(contact, d, fake);
  assert.deepEqual(off.map((r) => r.status), ["not_configured", "not_configured"]);
  assert.equal(waParam("a\n\nb\t c     d"), "a • b • c d");
});

test("contacts persist, unsubscribe links are signed and work without sign-in", async () => {
  await saveContact(contact);
  assert.equal((await readContact("sana@qadam-students.pk"))?.phone, "923001234567");
  assert.equal(await unsubscribe("forged.token"), null);
  assert.equal(await unsubscribe(unsubscribeToken("sana@qadam-students.pk")), "sana@qadam-students.pk");
  const after = await readContact("sana@qadam-students.pk");
  assert.equal(after?.emailOn, false);
  assert.equal(after?.whatsappOn, false);
});

test("marking a non-queued opportunity as submitted adds it to the tracker", async () => {
  await markSubmitted("sana@example.com", chev.id, "submitted", chev, new Date("2026-12-20T00:00:00Z"));
  const q = await readQueue("sana@example.com");
  const rec = q.records.find((r) => r.id === chev.id);
  assert.equal(rec?.status, "submitted");
  assert.equal(rec?.submittedAt, "2026-12-20T00:00:00.000Z");
});

test("test accounts (example.com etc.) are never messaged, even with keys set", async () => {
  assert.equal(isTestAccount("apply.123@example.com"), true);
  assert.equal(isTestAccount("x@sub.example.org"), true);
  assert.equal(isTestAccount("ayesha@gmail.com"), false);
  process.env.BREVO_API_KEY = "k"; process.env.REMINDER_FROM_EMAIL = "a@b.com"; process.env.WHATSAPP_TOKEN = "t"; process.env.WHATSAPP_PHONE_ID = "1";
  let calls = 0;
  const fake = (async () => { calls += 1; return new Response("{}", { status: 201 }); }) as unknown as typeof fetch;
  const res = await deliver({ ...contact, email: "apply.123@example.com" }, digestOn("2026-12-28")!, fake);
  assert.equal(calls, 0);
  assert.ok(res.every((r) => r.status === "not_configured"));
  for (const k of ["BREVO_API_KEY", "REMINDER_FROM_EMAIL", "WHATSAPP_TOKEN", "WHATSAPP_PHONE_ID"]) delete process.env[k];
});

test("email is double opt-in: nothing is sent until the address owner confirms", async () => {
  process.env.BREVO_API_KEY = "k"; process.env.REMINDER_FROM_EMAIL = "qadam@gmail.com";
  const sent: { subject: string; to: string; html: string }[] = [];
  const fake = (async (_u: string, init: RequestInit) => { const b = JSON.parse(String(init.body)); sent.push({ subject: b.subject, to: b.to[0].email, html: b.htmlContent }); return new Response("{}", { status: 201 }); }) as unknown as typeof fetch;
  const fresh: Contact = { ...contact, email: "hina@qadam-students.pk", whatsappOn: false, emailVerifiedAt: undefined };
  await saveContact(fresh);
  const before = await deliver(fresh, digestOn("2026-12-28")!, fake);
  assert.equal(before[0].status, "unconfirmed");
  assert.equal(sent.length, 0, "no digest before confirmation");
  const c1 = await sendConfirmation(fresh, "https://qadam.example", fake, new Date("2026-12-01T10:00:00Z"));
  assert.equal(c1.status, "unconfirmed");
  assert.equal(sent.length, 1);
  assert.match(sent[0].subject, /confirm/i);
  assert.match(sent[0].html, /\/api\/reminders\/confirm\?t=/);
  const again = await sendConfirmation((await readContact("hina@qadam-students.pk"))!, "https://qadam.example", fake, new Date("2026-12-01T10:03:00Z"));
  assert.equal(sent.length, 1, "no second confirmation within 10 minutes");
  assert.match(again.detail ?? "", /already sent/);
  assert.equal(await confirmEmail(unsubscribeToken("hina@qadam-students.pk")), null, "an unsubscribe token can't confirm");
  assert.equal(await confirmEmail(confirmToken("hina@qadam-students.pk")), "hina@qadam-students.pk");
  const verified = (await readContact("hina@qadam-students.pk"))!;
  assert.ok(verified.emailVerifiedAt);
  const after = await deliver(verified, digestOn("2026-12-28")!, fake);
  assert.equal(after[0].status, "sent");
  assert.equal(sent.length, 2);
  for (const k of ["BREVO_API_KEY", "REMINDER_FROM_EMAIL"]) delete process.env[k];
});
