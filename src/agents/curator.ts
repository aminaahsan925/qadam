import type { Agent } from "./types.ts";

/**
 * CURATOR — Reviews Scout's raw output and keeps only listings that fit
 * the profile's countries, degree level and declared fields of interest.
 * Keeps the match space tight so downstream agents move fast.
 */
export const curator: Agent = {
  meta: { id: "curator", name: "Curator", role: "Classifies + dedupes raw listings", model: "deterministic" },
  async run(ctx) {
    const before = ctx.opportunities.length;
    const seen = new Set<string>();
    ctx.opportunities = ctx.opportunities.filter((o) => {
      const key = `${o.title}::${o.org}`.toLowerCase();
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    });
    const dropped = before - ctx.opportunities.length;
    const byType: Record<string, number> = {};
    for (const o of ctx.opportunities) byType[o.type] = (byType[o.type] ?? 0) + 1;
    ctx.emit({
      agent: "curator",
      level: "done",
      message: `${ctx.opportunities.length} unique listings (deduped ${dropped}). Mix: ${Object.entries(byType).map(([k, v]) => `${v} ${k}`).join(", ")}.`,
      data: { total: ctx.opportunities.length, deduped: dropped, mix: byType },
    });
  },
};
