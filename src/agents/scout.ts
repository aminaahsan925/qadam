import type { Agent } from "./types.ts";
import { SOURCES } from "../lib/sources.ts";
import { fetchFeed } from "../lib/fetcher.ts";
import { itemToOpportunity } from "../lib/extractor.ts";

/**
 * SCOUT — Sweeps public opportunity feeds, normalises each listing into a
 * structured Opportunity, and hands them downstream. A quiet network (no
 * sources reachable) is a warning, not a failure: the curated store still
 * carries the crew's work.
 */
export const scout: Agent = {
  meta: { id: "scout", name: "Scout", role: "Pulls daily RSS from opportunity aggregators", model: "deterministic + Gemini Flash (parse)" },
  async run(ctx) {
    ctx.emit({ agent: "scout", level: "progress", message: `Sweeping ${SOURCES.length} source${SOURCES.length === 1 ? "" : "s"}…`, data: { sources: SOURCES.length } });
    let picked = 0;
    let unreachable = 0;
    for (const src of SOURCES) {
      try {
        const items = await fetchFeed(src, 8000);
        for (const it of items) {
          const opp = itemToOpportunity(it);
          if (!ctx.opportunities.some((o) => o.id === opp.id)) {
            ctx.opportunities.push(opp);
            ctx.discoveredIds.add(opp.id);
            picked += 1;
          }
        }
        ctx.emit({ agent: "scout", level: "progress", message: `${src.name}: ${items.length} item${items.length === 1 ? "" : "s"}`, data: { source: src.name, items: items.length } });
      } catch (e) {
        unreachable += 1;
        ctx.emit({ agent: "scout", level: "warn", message: `${src.name} unreachable (${(e as Error).message})` });
      }
    }
    ctx.emit({
      agent: "scout",
      level: "done",
      message: `Added ${picked} live opportunit${picked === 1 ? "y" : "ies"}; ${unreachable} source(s) quiet. Total store: ${ctx.opportunities.length}.`,
      data: { picked, unreachable, total: ctx.opportunities.length },
    });
  },
};
