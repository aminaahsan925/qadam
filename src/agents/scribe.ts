import type { Agent } from "./types.ts";
import type { MatchResult } from "../lib/types.ts";
import { writeStatement } from "../lib/writer.ts";

const CONCURRENCY = 3;
/** The whole crew must finish inside the hosting time limit, so Scribe gets a fixed budget. */
const BUDGET_MS = 20_000;

/**
 * SCRIBE — Writes a personal statement for each prioritised match, three at
 * a time, through the shared writer (Gemini → factual template,
 * cached per student). A slow or failed model call falls back to the
 * template for that draft only.
 */
export const scribe: Agent = {
  meta: { id: "scribe", name: "Scribe", role: "Plans each statement from the real profile", model: "Gemini → template" },
  async run(ctx) {
    const queue: MatchResult[] = [...ctx.priority];
    const started = Date.now();
    const results = new Map<string, { model: string; statement: string; ms: number; error?: string; cached?: boolean }>();
    const worker = async () => {
      for (let m = queue.shift(); m; m = queue.shift()) {
        const t0 = Date.now();
        const left = BUDGET_MS - (Date.now() - started);
        // Out of time: use a cached AI plan if there is one, otherwise the factual template.
        const fallback = () => writeStatement(ctx.profile, m.opportunity, { cacheScope: ctx.owner, cacheOnly: true });
        // A hard stop: model retries must not push the crew past the hosting time limit.
        const w = left > 4_000
          ? await Promise.race([
              writeStatement(ctx.profile, m.opportunity, { cacheScope: ctx.owner, timeoutMs: Math.min(15_000, left) }),
              new Promise<Awaited<ReturnType<typeof fallback>>>((r) => setTimeout(() => void fallback().then((f) => r({ ...f, error: "time budget" })), left)),
            ])
          : await fallback();
        results.set(m.opportunity.id, { ...w, ms: Date.now() - t0 });
        ctx.emit({
          agent: "scribe",
          level: w.error ? "warn" : "progress",
          message: `${m.opportunity.title.slice(0, 60)} · ${w.model === "template" ? "template" : `planned by ${w.modelId ?? w.model}`}${w.cached ? " (cached)" : ""} · ${w.statement.split(/\s+/).length} words · ${Date.now() - t0} ms${w.error ? " · AI busy, used the template" : ""}`,
          data: { id: m.opportunity.id, model: w.model },
        });
      }
    };
    await Promise.all(Array.from({ length: Math.min(CONCURRENCY, ctx.priority.length) }, worker));
    for (const m of ctx.priority) {
      const r = results.get(m.opportunity.id);
      if (r) ctx.drafts.push({ id: m.opportunity.id, model: r.model as "gemini" | "template", statement: r.statement });
    }
    const tally: Record<string, number> = {};
    for (const d of ctx.drafts) tally[d.model] = (tally[d.model] ?? 0) + 1;
    ctx.emit({
      agent: "scribe",
      level: "done",
      message: `${ctx.drafts.length} statement plan${ctx.drafts.length === 1 ? "" : "s"} ready · ${Object.entries(tally).map(([k, v]) => `${v} × ${k}`).join(", ") || "none"}.`,
      data: { count: ctx.drafts.length, models: tally },
    });
  },
};
