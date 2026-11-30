import type { Agent } from "./types.ts";
import { SOURCES } from "../lib/sources.ts";
import { runDiscovery } from "../lib/discovery.ts";

/**
 * SCOUT — Sweeps every opportunity feed in parallel, keeps concrete listings
 * (listicles, news and other-nationality-only items are filtered out),
 * merges them into the shared store, and hands the fresh ones downstream.
 * A quiet source is a warning, never a failure.
 */
export const scout: Agent = {
  meta: { id: "scout", name: "Scout", role: "Sweeps opportunity feeds in parallel", model: "deterministic parser" },
  async run(ctx) {
    if (ctx.offline) {
      ctx.emit({ agent: "scout", level: "done", message: `Offline run: using ${ctx.opportunities.length} stored listings.` });
      return;
    }
    ctx.emit({ agent: "scout", level: "progress", message: `Sweeping ${SOURCES.length} sources in parallel…`, data: { sources: SOURCES.length } });
    const { run, state } = await runDiscovery(ctx.now, { trigger: "crew" });
    for (const s of run.sources ?? []) {
      ctx.emit(
        s.ok
          ? { agent: "scout", level: "progress", message: `${s.name}: ${s.kept} kept of ${s.items} · ${s.ms} ms`, data: { source: s.name, kept: s.kept, items: s.items } }
          : { agent: "scout", level: "warn", message: `${s.name} unreachable (${s.error})` },
      );
    }
    const known = new Set(ctx.opportunities.map((o) => o.id));
    let added = 0;
    for (const r of state.items) {
      ctx.discoveredIds.add(r.opportunity.id);
      if (!known.has(r.opportunity.id)) {
        ctx.opportunities.push(r.opportunity);
        added += 1;
      }
    }
    const rejected = Object.entries(run.rejected ?? {}).map(([k, v]) => `${v} ${k}`).join(", ");
    const quiet = (run.sources ?? []).filter((s) => !s.ok).length;
    ctx.emit({
      agent: "scout",
      level: "done",
      message: `${run.found} new today, ${added} added to this run${rejected ? ` · filtered ${rejected}` : ""}${quiet ? ` · ${quiet} source(s) quiet` : ""}.`,
      data: { found: run.found, scanned: run.scanned, kept: run.kept, quiet },
    });
  },
};
