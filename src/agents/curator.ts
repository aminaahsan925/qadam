import type { Agent } from "./types.ts";
import { titleTokens, sameStory } from "../lib/extractor.ts";

/**
 * CURATOR — Merges the same programme reported by different sources
 * (curated entries win over live copies) and drops closed listings, so
 * downstream agents only see one clean, open record per opportunity.
 */
export const curator: Agent = {
  meta: { id: "curator", name: "Curator", role: "Dedupes across sources, drops closed listings", model: "deterministic" },
  async run(ctx) {
    const before = ctx.opportunities.length;
    const today = ctx.now.toISOString().slice(0, 10);
    const kept: { tokens: Set<string> }[] = [];
    let duplicates = 0;
    let closed = 0;
    const ordered = [...ctx.opportunities].sort((a, b) => (a.verified === b.verified ? 0 : a.verified === "curated" ? -1 : 1));
    ctx.opportunities = ordered.filter((o) => {
      if (o.deadline && o.deadline < today) {
        closed += 1;
        return false;
      }
      const tokens = titleTokens(o.title);
      if (kept.some((k) => sameStory(k.tokens, tokens))) {
        duplicates += 1;
        return false;
      }
      kept.push({ tokens });
      return true;
    });
    const byType: Record<string, number> = {};
    for (const o of ctx.opportunities) byType[o.type] = (byType[o.type] ?? 0) + 1;
    ctx.emit({
      agent: "curator",
      level: "done",
      message: `${ctx.opportunities.length} unique open listings of ${before} (merged ${duplicates} duplicates, dropped ${closed} closed). Mix: ${Object.entries(byType).map(([k, v]) => `${v} ${k}`).join(", ")}.`,
      data: { total: ctx.opportunities.length, duplicates, closed, mix: byType },
    });
  },
};
