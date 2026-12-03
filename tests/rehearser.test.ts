import { test } from "node:test";
import assert from "node:assert/strict";
import { generateQuestions, scoreAnswer } from "../src/lib/rehearser.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";

test("offline interview questions draw on the student's own achievement and goals", async () => {
  delete process.env.GEMINI_API_KEY;
  const qs = await generateQuestions(OPPORTUNITIES[0], { ...DEMO_PROFILE, achievements: "Built KisanMandi for 1,200 farmers", goals: "AI tools for agriculture" });
  assert.equal(qs.length, 6);
  assert.ok(qs.some((q) => q.prompt.includes("KisanMandi")));
  assert.ok(qs.some((q) => q.prompt.includes("AI tools for agriculture")));
});

test("answers get plain checks, not a grade", async () => {
  delete process.env.GEMINI_API_KEY;
  const q = { prompt: "Tell me about a project", focus: "evidence" };
  const vague = await scoreAnswer(q, "i did a lot of things and it went well");
  assert.ok(vague.checks.every((c) => !c.ok));
  assert.match(vague.feedback, /400 records a month/);
  const good = await scoreAnswer(q, "In 2025 I built KisanMandi, a Flutter app for wheat prices. Farmers in Multan were selling 15% below market. I interviewed 40 farmers, built the app in 6 weeks and trained volunteers with my friend Ayesha. Result: 1,200 farmers use it and report better prices at the mandi every week, which is why I want to study further and grow it across Punjab.");
  assert.ok(good.checks.every((c) => c.ok), JSON.stringify(good.checks));
});
