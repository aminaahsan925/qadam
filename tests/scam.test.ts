import { test } from "node:test";
import assert from "node:assert/strict";
import { scamRisk } from "../src/lib/scam.ts";

test("classic Pakistani scholarship scams are flagged high", () => {
  const posts = [
    "Fully funded UK scholarship 2027! Registration fee Rs. 3000 only. Send via JazzCash 0300-1234567.",
    "100% guaranteed admission and visa to Canada. Apply through our consultant who will process your file.",
    "Scholarship for Pakistani students. WhatsApp us at 0321 1234567 and send your CNIC and passport copy.",
    "Turkey scholarship apply now bit.ly/xyz12 — only 24 hours left, few seats left!",
    "Easypaisa account title: Admissions Office. Processing charges PKR 2500.",
  ];
  for (const p of posts) assert.equal(scamRisk(p).level, "high", p);
});

test("real listings that mention fees or WhatsApp are not flagged", () => {
  const posts = [
    "Chevening Scholarships cover tuition fees, a monthly stipend and return flights. There is no application fee. Apply at https://www.chevening.org/apply",
    "DAAD scholarship: free to apply. Deadline 15 October 2027. Details on https://www.daad.de",
    "Erasmus Mundus covers the participation fee and travel. Apply on the consortium website https://www.emjm.eu. Questions? WhatsApp 0300 1234567",
    "HEC need-based scholarship for undergraduate students. Apply through your university's financial aid office.",
  ];
  for (const p of posts) assert.equal(scamRisk(p).level, "low", `${p} → ${scamRisk(p).flags.join(", ")}`);
});

test("one soft flag is a caution, not a scam; model-found flags add to it", () => {
  const r = scamRisk("Apply now at tinyurl.com/scholar2027 for the fellowship.");
  assert.equal(r.level, "medium");
  assert.equal(scamRisk("Apply now at tinyurl.com/scholar2027", ["Asks for a deposit"]).level, "high");
});
