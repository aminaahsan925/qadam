import type { Opportunity } from "./types.ts";
import { SOURCES, type Source } from "./sources.ts";
import { fetchFeed, type FeedErrorKind, FeedError } from "./fetcher.ts";
import { itemToOpportunity, rejectReason, titleTokens, sameStory, restrictedAudience, isNewsOnly, tidyTitle, type Rejection } from "./extractor.ts";
import { kvGet, kvSet } from "./kv.ts";
import { readCommunity, SAFE } from "./community.ts";

const KEY = "discovered";
const MAX_ITEMS = 400;
const KEEP_DAYS = 60;
/** The feed refreshes itself in the background when the last sweep is older than this. */
export const STALE_AFTER_MS = 6 * 60 * 60 * 1000;

export interface DiscoveredRecord {
  opportunity: Opportunity;
  discoveredAt: string;
  lastSeenAt?: string;
}
export interface SourceStatus {
  id: string;
  name: string;
  ok: boolean;
  items: number;
  kept: number;
  ms: number;
  error?: string;
  kind?: FeedErrorKind;
}
export interface DiscoveryRun {
  at: string;
  found: number;
  kept?: number;
  scanned?: number;
  rejected?: Partial<Record<Rejection | "duplicate", number>>;
  errors: string[];
  sources?: SourceStatus[];
  ms?: number;
  trigger?: "cron" | "manual" | "auto" | "crew";
}
export interface DiscoveryState {
  runs: DiscoveryRun[];
  items: DiscoveredRecord[];
}

const EMPTY: DiscoveryState = { runs: [], items: [] };

export async function readDiscovery(): Promise<DiscoveryState> {
  const s = await kvGet<DiscoveryState>(KEY);
  return s && Array.isArray(s.items) && Array.isArray(s.runs) ? s : EMPTY;
}

export async function writeDiscovery(s: DiscoveryState): Promise<boolean> {
  return kvSet(KEY, s);
}

export function isStale(state: DiscoveryState, now = new Date(), maxAgeMs = STALE_AFTER_MS): boolean {
  const last = state.runs[0]?.at;
  return !last || now.getTime() - Date.parse(last) > maxAgeMs;
}

type RunOpts = { trigger?: DiscoveryRun["trigger"]; sources?: Source[]; fetchImpl?: typeof fetch; timeoutMs?: number };
type RunResult = { newItems: number; errors: string[]; state: DiscoveryState; run: DiscoveryRun };

const g = globalThis as typeof globalThis & { __qadamDiscovery?: Promise<RunResult> | null };

/**
 * Sweep every source in parallel, keep only concrete opportunities, merge
 * with what was found before, and persist. Concurrent callers share one run.
 */
export function runDiscovery(now: Date = new Date(), opts: RunOpts = {}): Promise<RunResult> {
  if (g.__qadamDiscovery) return g.__qadamDiscovery;
  const p = sweep(now, opts).finally(() => {
    g.__qadamDiscovery = null;
  });
  g.__qadamDiscovery = p;
  return p;
}

async function sweep(now: Date, opts: RunOpts): Promise<RunResult> {
  const started = Date.now();
  const sources = opts.sources ?? SOURCES;
  const state = await readDiscovery();
  const byId = new Map(state.items.map((r) => [r.opportunity.id, r]));
  const seen = state.items.map((r) => ({ id: r.opportunity.id, tokens: titleTokens(r.opportunity.title) }));
  const findSame = (tokens: Set<string>) => seen.find((x) => sameStory(x.tokens, tokens))?.id;
  const rejected: Partial<Record<Rejection | "duplicate", number>> = {};
  let added = 0;
  let scanned = 0;
  let kept = 0;

  const statuses = await Promise.all(
    sources.map(async (src): Promise<SourceStatus> => {
      const t0 = Date.now();
      try {
        const items = await fetchFeed(src, { timeoutMs: opts.timeoutMs ?? 9000, fetchImpl: opts.fetchImpl });
        let keptHere = 0;
        for (const it of items) {
          scanned += 1;
          const why = rejectReason(it, { news: src.news, now });
          if (why) {
            rejected[why] = (rejected[why] ?? 0) + 1;
            continue;
          }
          const opp = itemToOpportunity(it, { news: src.news, defaultType: src.tag });
          const tokens = titleTokens(opp.title);
          const existingId = byId.has(opp.id) ? opp.id : findSame(tokens);
          if (existingId) {
            const rec = byId.get(existingId);
            if (rec) rec.lastSeenAt = now.toISOString();
            if (existingId !== opp.id) rejected.duplicate = (rejected.duplicate ?? 0) + 1;
            keptHere += 1;
            continue;
          }
          byId.set(opp.id, { opportunity: opp, discoveredAt: now.toISOString(), lastSeenAt: now.toISOString() });
          seen.push({ id: opp.id, tokens });
          added += 1;
          keptHere += 1;
        }
        kept += keptHere;
        return { id: src.id, name: src.name, ok: true, items: items.length, kept: keptHere, ms: Date.now() - t0 };
      } catch (e) {
        const err = e as FeedError;
        return { id: src.id, name: src.name, ok: false, items: 0, kept: 0, ms: Date.now() - t0, error: err.message, kind: err.kind };
      }
    }),
  );

  const cutoff = now.getTime() - KEEP_DAYS * 86_400_000;
  const today = now.toISOString().slice(0, 10);
  const items = [...byId.values()]
    .filter((r) => Date.parse(r.lastSeenAt ?? r.discoveredAt) >= cutoff)
    .filter((r) => !r.opportunity.deadline || r.opportunity.deadline >= today)
    .sort((a, b) => Date.parse(b.discoveredAt) - Date.parse(a.discoveredAt))
    .slice(0, MAX_ITEMS);

  const run: DiscoveryRun = {
    at: now.toISOString(),
    found: added,
    kept,
    scanned,
    rejected,
    errors: statuses.filter((s) => !s.ok).map((s) => `${s.name}: ${s.error}`),
    sources: statuses,
    ms: Date.now() - started,
    trigger: opts.trigger ?? "manual",
  };
  const next: DiscoveryState = { runs: [run, ...state.runs].slice(0, 20), items };
  await writeDiscovery(next);
  return { newItems: added, errors: run.errors, state: next, run };
}

/**
 * Curated listings, then posts students shared, then everything discovered.
 * A later copy of a programme already in an earlier group is dropped.
 */
export async function allOpportunities(curated: Opportunity[]): Promise<{ opportunities: Opportunity[]; discovered: DiscoveredRecord[]; shared: Opportunity[]; lastRun?: DiscoveryRun }> {
  const [state, community] = await Promise.all([readDiscovery(), readCommunity()]);
  const seen = curated.map((o) => titleTokens(o.title));
  const fresh = (title: string) => {
    const t = titleTokens(title);
    if (seen.some((c) => sameStory(c, t))) return false;
    seen.push(t);
    return true;
  };
  // Posts the fact-checker flagged as suspicious or fake never reach other students.
  // Listings written for another nationality are kept, but marked so the matcher files them under
  // "not for you"; news that only reports on a programme (no deadline, no call to apply) is dropped.
  const refine = (o: Opportunity): Opportunity => {
    if (o.verified === "curated") return o;
    const title = tidyTitle(o.title);
    const only = o.countries.length ? [] : restrictedAudience(`${o.title}. ${o.summary}`);
    return only.length ? { ...o, title, countries: only } : title === o.title ? o : { ...o, title };
  };
  const shared = community.filter((r) => r.trust && SAFE.has(r.trust.verdict)).map((r) => ({ ...r.opportunity, shares: r.shares })).filter((o) => fresh(o.title));
  const discovered = state.items
    .filter((r) => !isNewsOnly(r.opportunity) && fresh(r.opportunity.title))
    .map((r) => ({ ...r, opportunity: refine(r.opportunity) }));
  const sharedRefined = shared.map(refine);
  return { opportunities: [...curated, ...sharedRefined, ...discovered.map((r) => r.opportunity)], discovered, shared: sharedRefined, lastRun: state.runs[0] };
}
