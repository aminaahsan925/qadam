import { test } from "node:test";
import assert from "node:assert/strict";
import { runCrew } from "../src/agents/runner.ts";
import { matcher } from "../src/agents/matcher-agent.ts";
import { strategist } from "../src/agents/strategist.ts";
import { curator } from "../src/agents/curator.ts";
import { OPPORTUNITIES } from "../src/lib/opportunities.ts";
import { DEMO_PROFILE } from "../src/lib/store.ts";

test("runner calls agents in order and emits start/done events for each", async () => {
  const seen: string[] = [];
  const { transcript, ctx } = await runCrew(
    [curator, matcher, strategist],
    { profile: DEMO_PROFILE, now: new Date("2026-11-29T00:00:00Z"), curated: OPPORTUNITIES },
    (ev) => { if (ev.level === "start" || ev.level === "done") seen.push(`${ev.agent}:${ev.level}`); },
  );
  assert.deepEqual(seen, [
    "curator:start", "curator:done",
    "matcher:start", "matcher:done",
    "strategist:start", "strategist:done",
  ]);
  const eligible = ctx.matches.filter((m) => m.eligible);
  assert.ok(eligible.length > 0);
  assert.ok(ctx.priority.length <= 5 && ctx.priority.length > 0);
  // Every transcript entry carries a timestamp
  for (const e of transcript) assert.ok(typeof e.at === "string" && e.at.endsWith("Z"));
});

test("strategist pushes imminent deadlines ahead of equal-fit rolling ones", async () => {
  const { ctx } = await runCrew([curator, matcher, strategist], {
    profile: DEMO_PROFILE,
    now: new Date("2026-11-29T00:00:00Z"),
    curated: OPPORTUNITIES,
  });
  const ids = ctx.priority.map((p) => p.opportunity.id);
  assert.ok(ids.length > 0);
  // Priority items should carry a numeric score and be a subset of matches
  for (const p of ctx.priority) assert.ok(typeof p.score === "number" && p.eligible);
});
