import { test } from "node:test";
import assert from "node:assert/strict";
import { deadlineIcs, whatsappShareUrl } from "../src/lib/ics.ts";

test("a deadline becomes an all-day calendar event with week and day alarms", () => {
  const ics = deadlineIcs({ id: "csc-china", title: "Chinese Government Scholarship, via HEC; 2027", org: "CSC", deadline: "2027-01-05", url: "https://hec.gov.pk/x", now: new Date("2026-12-03T10:00:00Z") });
  assert.match(ics, /^BEGIN:VCALENDAR\r\n/);
  assert.match(ics, /DTSTART;VALUE=DATE:20270105\r\n/);
  assert.match(ics, /DTEND;VALUE=DATE:20270106\r\n/);
  assert.match(ics, /TRIGGER:-P7D/);
  assert.match(ics, /SUMMARY:Deadline: Chinese Government Scholarship\\, via HEC\\; 2027/);
  assert.ok(ics.split("\r\n").every((l) => l.length <= 75), "lines are folded");
});

test("the WhatsApp share link carries the message encoded", () => {
  assert.equal(whatsappShareUrl("Apply by 5 Jan & share"), "https://wa.me/?text=Apply%20by%205%20Jan%20%26%20share");
});
