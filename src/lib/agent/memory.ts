import { kvGet, kvSet } from "../kv.ts";

/**
 * What the agent remembers about one student between conversations and daily
 * runs: things the student told it, and everything it did for them. The daily
 * agent reads this to follow up; the feed shows the action log.
 */
export interface AgentAction { at: string; kind: "search" | "verify" | "plan" | "draft" | "review" | "reminder" | "status" | "found" | "nudge" | "note"; text: string; oppId?: string; by: "chat" | "daily" }
export interface AgentMemory { notes: { at: string; text: string }[]; actions: AgentAction[]; notified: Record<string, string>; lastDailyAt?: string }

const key = (email: string) => `memory:${email.toLowerCase()}`;
const EMPTY = (): AgentMemory => ({ notes: [], actions: [], notified: {} });

export async function readMemory(email: string): Promise<AgentMemory> {
  const m = await kvGet<AgentMemory>(key(email), { fresh: true });
  return m && Array.isArray(m.actions) ? { ...EMPTY(), ...m } : EMPTY();
}

export async function writeMemory(email: string, m: AgentMemory): Promise<void> {
  m.notes = m.notes.slice(-30);
  m.actions = m.actions.slice(-60);
  const cutoff = Date.now() - 120 * 86_400_000;
  m.notified = Object.fromEntries(Object.entries(m.notified).filter(([, at]) => Date.parse(at) > cutoff));
  await kvSet(key(email), m);
}

/** Read, change and save in one step (always on a fresh copy). */
export async function updateMemory(email: string, fn: (m: AgentMemory) => void): Promise<AgentMemory> {
  const m = await readMemory(email);
  fn(m);
  await writeMemory(email, m);
  return m;
}

export function memoryForPrompt(m: AgentMemory): string {
  const notes = m.notes.slice(-8).map((n) => `- ${n.text}`).join("\n");
  const acts = m.actions.slice(-8).map((a) => `- ${a.at.slice(0, 10)} ${a.text}`).join("\n");
  return [notes && `What the student told you before:\n${notes}`, acts && `What you already did for them:\n${acts}`].filter(Boolean).join("\n\n") || "No memory yet: this is your first conversation.";
}
