import type { Agent, AgentContext, TraceEvent } from "./types.ts";
import type { Opportunity, Profile } from "../lib/types.ts";

/**
 * Runs the crew in order. Every event is timestamped, relayed to the
 * listener (the SSE stream) and kept for the transcript; the done / error
 * event of each agent carries its wall time. One agent failing is reported
 * and the crew continues with what it has.
 */
export async function runCrew(
  agents: Agent[],
  init: { profile: Profile; now: Date; curated: Opportunity[]; opportunities?: Opportunity[]; discoveredIds?: Set<string>; owner?: string; offline?: boolean },
  listener?: (ev: TraceEvent) => void,
): Promise<{ transcript: TraceEvent[]; ctx: AgentContext; ms: number }> {
  const transcript: TraceEvent[] = [];
  const crewStart = Date.now();
  let current: { id: string; start: number } | null = null;
  const ctx: AgentContext = {
    profile: init.profile,
    owner: init.owner,
    now: init.now,
    curated: init.curated,
    opportunities: [...(init.opportunities ?? init.curated)],
    discoveredIds: new Set(init.discoveredIds ?? []),
    matches: [],
    priority: [],
    drafts: [],
    offline: init.offline,
    emit: (ev) => {
      const full: TraceEvent = { at: new Date().toISOString(), ...ev };
      if (current && ev.agent === current.id && (ev.level === "done" || ev.level === "error") && full.ms === undefined) {
        full.ms = Date.now() - current.start;
      }
      transcript.push(full);
      try {
        listener?.(full);
      } catch {}
    },
  };

  for (const agent of agents) {
    const { id } = agent.meta;
    current = { id, start: Date.now() };
    ctx.emit({ agent: id, level: "start", message: `${agent.meta.role} — ${agent.meta.model}` });
    try {
      await agent.run(ctx);
    } catch (e) {
      ctx.emit({ agent: id, level: "error", message: (e as Error).message });
    }
  }
  return { transcript, ctx, ms: Date.now() - crewStart };
}
