import type { Agent } from "./types.ts";
import type { MatchResult } from "../lib/types.ts";
import { writeStatement } from "../lib/writer.ts";

const CONCURRENCY = 3;

/**
 * SCRIBE — Writes a personal statement for each prioritised match, three at
 * a time, through the shared writer (Claude → Gemini → factual template,
 * cached per student). A slow or failed model call falls back to the
 * template for that draft only.
 */
export const scribe: Agent = {
  meta: { id: "scribe", name: "Scribe", role: "Drafts statements grounded on the profile", model: "Claude → Gemini → template" },
  async run(ctx) {
    const queue: MatchResult[] = [...ctx.priority];
    const results = new Map<string, { model: string; statement: string; ms: number; error?: string; cached?: boolean }>();
    const worker = async () => {
      for (let m = queue.shift(); m; m = queue.shift()) {
        const t0 = Date.now();
        const w = await writeStatement(ctx.profile, m.opportunity, { cacheScope: ctx.owner, timeoutMs: 20_000 });
        results.set(m.opportunity.id, { ...w, ms: Date.now() - t0 });
        ctx.emit({
          agent: "scribe",
          level: w.error ? "warn" : "progress",
          message: `${m.opportunity.title.slice(0, 60)} · ${w.model === "template" ? "template" : `written by ${w.modelId ?? w.model}`}${w.cached ? " (cached)" : ""} · ${w.statement.split(/\s+/).length} words · ${Date.now() - t0} ms${w.error ? ` · ${w.error}` : ""}`,
          data: { id: m.opportunity.id, model: w.model },
        });
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ctx.priority.length) }, worker));
    for (const m of ctx.priority) {
      const r = results.get(m.opportunity.id);
      if (r) ctx.drafts.push({ id: m.opportunity.id, model: r.model as "claude" | "gemini" | "template", statement: r.statement });
    }
    const tally: Record<string, number> = {};
    for (const d of ctx.drafts) tally[d.model] = (tally[d.model] ?? 0) + 1;
    ctx.emit({
      agent: "scribe",
      level: "done",
      message: `${ctx.drafts.length} statement${ctx.drafts.length === 1 ? "" : "s"} written · ${Object.entries(tally).map(([k, v]) => `${v} × ${k}`).join(", ") || "none"}.`,
      data: { count: ctx.drafts.length, models: tally },
    });
  },
};
