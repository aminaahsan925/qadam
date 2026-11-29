import { promises as fs } from "fs";
import path from "path";
import type { Opportunity } from "./types.ts";
import { SOURCES } from "./sources.ts";
import { fetchFeed } from "./fetcher.ts";
import { itemToOpportunity } from "./extractor.ts";

const FILE = path.join(process.cwd(), "data", "discovered.json");

export interface DiscoveredRecord {
  opportunity: Opportunity;
  discoveredAt: string;
}
export interface DiscoveryState {
  runs: { at: string; found: number; errors: string[] }[];
  items: DiscoveredRecord[];
}

const EMPTY: DiscoveryState = { runs: [], items: [] };

export async function readDiscovery(): Promise<DiscoveryState> {
  try {
    return JSON.parse(await fs.readFile(FILE, "utf8")) as DiscoveryState;
  } catch {
    return EMPTY;
  }
}

export async function writeDiscovery(s: DiscoveryState): Promise<void> {
  await fs.mkdir(path.dirname(FILE), { recursive: true });
  try { await fs.writeFile(FILE, JSON.stringify(s, null, 2)); } catch {}
}

/** Run every configured source. Merge new items by id; drop items older than 90 days. */
export async function runDiscovery(now: Date = new Date()): Promise<{ newItems: number; errors: string[]; state: DiscoveryState }> {
  const state = await readDiscovery();
  const errors: string[] = [];
  const existing = new Map(state.items.map((r) => [r.opportunity.id, r]));
  let added = 0;
  await Promise.all(
    SOURCES.map(async (s) => {
      try {
        const items = await fetchFeed(s);
        for (const it of items) {
          const opp = itemToOpportunity(it);
          if (!existing.has(opp.id)) {
            existing.set(opp.id, { opportunity: opp, discoveredAt: now.toISOString() });
            added += 1;
          }
        }
      } catch (e) {
        errors.push(`${s.name}: ${(e as Error).message}`);
      }
    }),
  );
  const cutoff = now.getTime() - 90 * 24 * 60 * 60 * 1000;
  const items = [...existing.values()].filter((r) => Date.parse(r.discoveredAt) >= cutoff);
  const next: DiscoveryState = {
    runs: [{ at: now.toISOString(), found: added, errors }, ...state.runs].slice(0, 20),
    items,
  };
  await writeDiscovery(next);
  return { newItems: added, errors, state: next };
}

export async function allOpportunities(curated: Opportunity[]): Promise<{ opportunities: Opportunity[]; discovered: DiscoveredRecord[]; lastRun?: DiscoveryState["runs"][0] }> {
  const state = await readDiscovery();
  const discoveredOpps = state.items.map((r) => r.opportunity);
  return { opportunities: [...curated, ...discoveredOpps], discovered: state.items, lastRun: state.runs[0] };
}
