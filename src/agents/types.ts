import type { Opportunity, Profile, MatchResult } from "../lib/types.ts";
import type { WriterModel } from "../lib/writer.ts";

/**
 * Qadam runs its work as a crew of specialist agents, each with a clearly
 * stated role and model (deterministic rules, Gemini, Claude). The runner
 * calls them in dependency order and streams every handoff into the UI.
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
  /** Wall time the agent took, on its done / error event. */
  ms?: number;
  data?: Record<string, unknown>;
}

export interface AgentContext {
  profile: Profile;
  /** Whose statements are cached (the signed-in email). */
  owner?: string;
  now: Date;
  curated: Opportunity[];
  opportunities: Opportunity[];
  discoveredIds: Set<string>;
  matches: MatchResult[];
  priority: MatchResult[];
  drafts: { id: string; model: WriterModel; statement: string }[];
  zipBytes?: Uint8Array;
  /** Skip the live network sweep (tests). */
  offline?: boolean;
  emit: (ev: Omit<TraceEvent, "at">) => void;
}

export interface Agent {
  meta: AgentMeta;
  run: (ctx: AgentContext) => Promise<void>;
}
