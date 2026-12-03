import type { Opportunity } from "./types.ts";
import { kvGet, kvSet } from "./kv.ts";
import { titleTokens, sameStory } from "./extractor.ts";

/**
 * Opportunities students shared from Instagram, LinkedIn, WhatsApp and
 * Facebook. Every share makes the listing visible to every other student it
 * fits — students are the scouts. Only the listing is stored, never who
 * shared it.
 */

const KEY = "community";
const MAX = 300;
const KEEP_DAYS = 60;

export interface SharedRecord {
  opportunity: Opportunity;
  firstSharedAt: string;
  lastSharedAt: string;
  shares: number;
  /** The fact-checker's verdict; suspicious or fake posts are kept out of everyone's feed. */
  trust?: { verdict: string; score: number; at: string };
}

export async function readCommunity(opts: { fresh?: boolean } = {}): Promise<SharedRecord[]> {
  const items = await kvGet<SharedRecord[]>(KEY, opts);
  return Array.isArray(items) ? items : [];
}

/** Add a shared listing, or bump the share count of the same listing shared before. */
export async function addShared(opp: Opportunity, now = new Date()): Promise<SharedRecord> {
  const items = await readCommunity({ fresh: true });
  const tokens = titleTokens(opp.title);
  let rec = items.find((r) => r.opportunity.id === opp.id || (sameStory(titleTokens(r.opportunity.title), tokens) && r.opportunity.org === opp.org));
  if (rec) {
    rec.shares += 1;
    rec.lastSharedAt = now.toISOString();
    // Keep the richer version of the listing.
    if (!rec.opportunity.deadline && opp.deadline) rec.opportunity = { ...opp, id: rec.opportunity.id };
  } else {
    rec = { opportunity: opp, firstSharedAt: now.toISOString(), lastSharedAt: now.toISOString(), shares: 1 };
    items.unshift(rec);
  }
  rec.opportunity.shares = rec.shares;
  const today = now.toISOString().slice(0, 10);
  const cutoff = now.getTime() - KEEP_DAYS * 86_400_000;
  const kept = items
    .filter((r) => (!r.opportunity.deadline || r.opportunity.deadline >= today) && Date.parse(r.lastSharedAt) >= cutoff)
    .slice(0, MAX);
  await kvSet(KEY, kept);
  return rec;
}

/** Record the fact-checker's verdict on a shared post. */
export async function markTrust(id: string, trust: { verdict: string; score: number }, now = new Date()): Promise<void> {
  const items = await readCommunity({ fresh: true });
  const rec = items.find((r) => r.opportunity.id === id);
  if (!rec) return;
  rec.trust = { ...trust, at: now.toISOString() };
  await kvSet(KEY, items);
}

export const UNSAFE = new Set(["suspicious", "fake"]);
/** Only posts the fact-checker confirmed reach other students' feeds. */
export const SAFE = new Set(["verified", "likely_real"]);

/* ── Scam shield: every fake or suspicious post a student checks, so the next student is warned. ── */
const SCAM_KEY = "community:scams";
export interface ScamRecord { title: string; verdict: string; score: number; at: string; count: number }

export async function readScams(opts: { fresh?: boolean } = {}): Promise<ScamRecord[]> {
  const items = await kvGet<ScamRecord[]>(SCAM_KEY, opts);
  return Array.isArray(items) ? items : [];
}

/** Log an unsafe verdict (same title checked again just bumps its count). Safe verdicts are ignored. */
export async function recordScam(title: string, check: { verdict: string; score: number }, now = new Date()): Promise<void> {
  if (!UNSAFE.has(check.verdict) || !title.trim()) return;
  const items = await readScams({ fresh: true });
  const key = title.trim().toLowerCase();
  const hit = items.find((r) => r.title.toLowerCase() === key);
  if (hit) {
    hit.count += 1;
    hit.at = now.toISOString();
    hit.verdict = check.verdict;
  } else {
    items.unshift({ title: title.trim().slice(0, 140), verdict: check.verdict, score: check.score, at: now.toISOString(), count: 1 });
  }
  const cutoff = now.getTime() - KEEP_DAYS * 86_400_000;
  await kvSet(SCAM_KEY, items.filter((r) => Date.parse(r.at) >= cutoff).sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 100));
}
