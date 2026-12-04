import { test } from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { validSignature, parseWebhook, wantsCheck, formatVerdict } from "../src/lib/whatsapp-bot.ts";

const sign = (body: string, secret: string) => `sha256=${createHmac("sha256", secret).update(body).digest("hex")}`;

test("webhook signature: right secret passes, anything else fails closed", () => {
  const body = '{"entry":[]}';
  assert.equal(validSignature(body, sign(body, "s3cret"), "s3cret"), true);
  assert.equal(validSignature(body, sign(body, "other"), "s3cret"), false);
  assert.equal(validSignature(body, sign(body, "s3cret"), undefined), false);
  assert.equal(validSignature(body, null, "s3cret"), false);
  assert.equal(validSignature(`${body} `, sign(body, "s3cret"), "s3cret"), false);
});

test("parses text and image messages, ignores status updates", () => {
  const body = {
    entry: [{ changes: [
      { value: { contacts: [{ wa_id: "923001234567", profile: { name: "Ayesha" } }], messages: [
        { id: "m1", from: "923001234567", type: "text", text: { body: "Is this real?" } },
        { id: "m2", from: "923001234567", type: "image", image: { id: "img9", caption: "scholarship" } },
        { id: "m3", from: "923001234567", type: "sticker" },
      ] } },
      { value: { statuses: [{ id: "s1", status: "delivered" }] } },
    ] }],
  };
  const msgs = parseWebhook(body);
  assert.equal(msgs.length, 2);
  assert.deepEqual(msgs[0], { id: "m1", from: "923001234567", name: "Ayesha", text: "Is this real?" });
  assert.equal(msgs[1].imageId, "img9");
  assert.deepEqual(parseWebhook(null), []);
});

test("hellos get the intro; posts, links and screenshots get checked", () => {
  const m = (text: string, imageId?: string) => ({ id: "x", from: "1", text, imageId });
  assert.equal(wantsCheck(m("hi")), false);
  assert.equal(wantsCheck(m("https://chevening.org")), true);
  assert.equal(wantsCheck(m("", "img")), true);
  assert.equal(wantsCheck(m("GLOBAL SCHOLARSHIP 2027: pay Rs 3000 via JazzCash, 100% selection guaranteed")), true);
});

test("a scam verdict shows the warnings and the never-pay rule", () => {
  const text = formatVerdict("Global Excellence Scholarship", {
    verdict: "fake", score: 0, summary: "Asks for a fee.", steps: [], sources: [], closed: false, via: "rules",
    signals: [{ kind: "bad", text: "Asks for a fee via JazzCash" }, { kind: "good", text: "Has a deadline" }],
  }, "roman", "https://qadam.example");
  assert.match(text, /🔴 \*Ghaliban fraud\* · 0\/100/);
  assert.match(text, /⚠️ Asks for a fee via JazzCash/);
  assert.doesNotMatch(text, /Has a deadline/);
  assert.match(text, /kabhi fee na dein/);
  assert.match(text, /https:\/\/qadam\.example/);
});
