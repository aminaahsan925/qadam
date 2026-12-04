import { test, afterEach } from "node:test";
import assert from "node:assert/strict";
import { sendEmail, emailProvider, emailSender, setMailTransportForTests } from "../src/lib/notify.ts";

const KEYS = ["SMTP_HOST", "SMTP_PORT", "SMTP_EMAIL", "SMTP_APP_PASSWORD", "BREVO_API_KEY", "REMINDER_FROM_EMAIL"];
afterEach(() => {
  for (const k of KEYS) delete process.env[k];
  setMailTransportForTests(null);
});
const msg = { to: "sana@qadam-students.pk", name: "Sana Tariq", subject: "3 deadlines this week", html: "<p>Hi</p>", text: "Hi", unsubscribeUrl: "https://qadam.example/unsubscribe?t=x" };
const noFetch = (async () => { throw new Error("Brevo must not be called when SMTP is set"); }) as unknown as typeof fetch;

function gmail() {
  process.env.SMTP_HOST = "smtp.gmail.com";
  process.env.SMTP_PORT = "587";
  process.env.SMTP_EMAIL = "qadam.app@gmail.com";
  process.env.SMTP_APP_PASSWORD = "abcd efgh ijkl mnop";
}

test("no email settings: nothing is sent and the reason says what to add", async () => {
  assert.equal(emailProvider(), null);
  const r = await sendEmail(msg, noFetch);
  assert.equal(r.status, "not_configured");
  assert.match(r.detail!, /SMTP_HOST/);
});

test("Gmail SMTP: sends from the Gmail account with an unsubscribe header, and is preferred over Brevo", async () => {
  gmail();
  process.env.BREVO_API_KEY = "brevo-key";
  process.env.REMINDER_FROM_EMAIL = "other@gmail.com";
  const sent: Record<string, any>[] = [];
  setMailTransportForTests({ sendMail: (async (m: Record<string, any>) => { sent.push(m); return { messageId: "1" }; }) as any });
  assert.equal(emailProvider(), "smtp");
  assert.equal(emailSender(), "qadam.app@gmail.com");
  const r = await sendEmail(msg, noFetch);
  assert.deepEqual(r, { channel: "email", status: "sent" });
  assert.deepEqual(sent[0].from, { name: "Qadam", address: "qadam.app@gmail.com" });
  assert.deepEqual(sent[0].to, { name: "Sana Tariq", address: "sana@qadam-students.pk" });
  assert.equal(sent[0].subject, msg.subject);
  assert.equal(sent[0].list.unsubscribe, msg.unsubscribeUrl);
});

test("a wrong app password is reported as an error with a hint, never thrown", async () => {
  gmail();
  setMailTransportForTests({ sendMail: (async () => { throw Object.assign(new Error("Invalid login: 535-5.7.8 Username and Password not accepted"), { responseCode: 535, code: "EAUTH" }); }) as any });
  const r = await sendEmail(msg, noFetch);
  assert.equal(r.status, "error");
  assert.match(r.detail!, /^SMTP 535/);
  assert.match(r.detail!, /app password/);
  assert.doesNotMatch(r.detail!, /abcd/);
});

test("SMTP needs host, email and password; with one missing, Brevo is used if set", () => {
  process.env.SMTP_HOST = "smtp.gmail.com";
  process.env.SMTP_EMAIL = "qadam.app@gmail.com";
  assert.equal(emailProvider(), null);
  process.env.BREVO_API_KEY = "brevo-key";
  process.env.REMINDER_FROM_EMAIL = "qadam.app@gmail.com";
  assert.equal(emailProvider(), "brevo");
});
