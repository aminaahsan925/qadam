import { test } from "node:test";
import assert from "node:assert/strict";
import { geminiStatement } from "../src/lib/gemini.ts";

test("gemini client returns null when GEMINI_API_KEY is not set", async () => {
  delete process.env.GEMINI_API_KEY;
  const out = await geminiStatement("Hello");
  assert.equal(out, null);
});

test("gemini client parses a valid response body", async () => {
  process.env.GEMINI_API_KEY = "test-key";
  const fake = (async () => new Response(JSON.stringify({ candidates: [{ content: { parts: [{ text: "Drafted statement." }] } }] }), { status: 200, headers: { "content-type": "application/json" } })) as unknown as typeof fetch;
  const out = await geminiStatement("Prompt", fake);
  delete process.env.GEMINI_API_KEY;
  assert.equal(out, "Drafted statement.");
});
