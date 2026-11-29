import { test } from "node:test";
import assert from "node:assert/strict";
import { packToPdf, packToDocx } from "../src/lib/documents.ts";
import { buildPack } from "../src/lib/drafter.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";

test("PDF and DOCX export produce valid non-empty files", async () => {
  const opp = OPPORTUNITIES.find((o) => o.id === "fulbright-pakistan")!;
  const pack = buildPack(DEMO_PROFILE, opp, new Date("2026-11-29T00:00:00Z"));
  const pdf = await packToPdf(pack);
  assert.ok(pdf.byteLength > 1500, `PDF too small: ${pdf.byteLength}`);
  assert.equal(new TextDecoder().decode(pdf.slice(0, 4)), "%PDF");
  const docx = await packToDocx(pack);
  assert.ok(docx.byteLength > 1500, `DOCX too small: ${docx.byteLength}`);
  assert.equal(docx.slice(0, 2).toString("binary"), "PK");
});
