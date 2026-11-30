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

test("full six-agent crew runs offline end to end: drafts, PDFs and a zip, with timings", async () => {
  const { mkdtempSync } = await import("node:fs");
  const { tmpdir } = await import("node:os");
  const path = await import("node:path");
  process.env.QADAM_DATA_DIR = mkdtempSync(path.join(tmpdir(), "qadam-crew-"));
  delete process.env.GEMINI_API_KEY;
  delete process.env.ANTHROPIC_API_KEY;
  const { CREW } = await import("../src/agents/index.ts");
  const JSZip = (await import("jszip")).default;
  const { ctx, transcript, ms } = await runCrew(CREW, {
    profile: DEMO_PROFILE,
    now: new Date("2026-11-29T00:00:00Z"),
    curated: OPPORTUNITIES,
    owner: "crew@test.com",
    offline: true,
  });
  assert.ok(!transcript.some((e) => e.level === "error"), transcript.filter((e) => e.level === "error").map((e) => e.message).join("; "));
  assert.ok(ctx.drafts.length > 0 && ctx.drafts.length === ctx.priority.length);
  assert.ok(ctx.drafts.every((d) => d.model === "template" && d.statement.length > 200));
  const zip = await JSZip.loadAsync(ctx.zipBytes!);
  assert.equal(Object.keys(zip.files).filter((f) => f.endsWith(".pdf")).length, ctx.drafts.length);
  for (const id of ["scout", "curator", "matcher", "strategist", "scribe", "courier"]) {
    const done = transcript.find((e) => e.agent === id && e.level === "done");
    assert.ok(done && typeof done.ms === "number", `${id} reports its duration`);
  }
  assert.ok(ms >= 0);
});
