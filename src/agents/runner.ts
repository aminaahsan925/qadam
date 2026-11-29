import type { Agent, AgentContext, TraceEvent } from "./types.ts";
import type { Opportunity, Profile } from "../lib/types.ts";

/**
 * Orchestrates the crew sequentially. Each agent emits trace events
 * through ctx.emit; the runner relays them to any listener and records
 * every event for a final transcript.
 */
export async function runCrew(
  agents: Agent[],
  init: { profile: Profile; now: Date; curated: Opportunity[] },
  listener?: (ev: TraceEvent) => void,
): Promise<{ transcript: TraceEvent[]; ctx: AgentContext }> {
  const transcript: TraceEvent[] = [];
  const ctx: AgentContext = {
    profile: init.profile,
    now: init.now,
    curated: init.curated,
    opportunities: [...init.curated],
    discoveredIds: new Set<string>(),
    matches: [],
    priority: [],
    drafts: [],
    emit: (ev) => {
      const full: TraceEvent = { at: new Date().toISOString(), ...ev };
      transcript.push(full);
      listener?.(full);
    },
  };

  for (const agent of agents) {
    const { id } = agent.meta;
    ctx.emit({ agent: id, level: "start", message: `${agent.meta.role} — ${agent.meta.model}` });
    try {
      await agent.run(ctx);
    } catch (e) {
      ctx.emit({ agent: id, level: "error", message: (e as Error).message });
    }
  }
  return { transcript, ctx };
}
