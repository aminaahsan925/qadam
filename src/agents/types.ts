import type { Opportunity, Profile, MatchResult } from "../lib/types.ts";

/**
 * Qadam runs its work as a crew of specialist agents, each with a clearly
 * stated role and a model (deterministic, Gemini Flash, Sonnet, ...). The
 * runner calls them in dependency order and streams every handoff into
 * the UI so a judge can watch the agents work.
 */
export interface AgentMeta {
  id: string;
  name: string;
  role: string;
  model: string;
}

export type TraceLevel = "start" | "progress" | "done" | "warn" | "error";

export interface TraceEvent {
  at: string;
  agent: string;
  level: TraceLevel;
  message: string;
  data?: Record<string, unknown>;
}

export interface AgentContext {
  profile: Profile;
  now: Date;
  curated: Opportunity[];
  opportunities: Opportunity[];
  discoveredIds: Set<string>;
  matches: MatchResult[];
  priority: MatchResult[];
  drafts: { id: string; model: "gemini" | "claude" | "template"; statement: string }[];
  zipBytes?: Uint8Array;
  emit: (ev: Omit<TraceEvent, "at">) => void;
}

export interface Agent {
  meta: AgentMeta;
  run: (ctx: AgentContext) => Promise<void>;
}
