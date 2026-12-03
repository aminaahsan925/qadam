import { createHmac } from "node:crypto";
import type { Opportunity } from "./types.ts";
import { kvGet, kvSet, kvHGet, kvHGetAll, kvHSet, kvHDel, kvSAdd, kvSMembers, kvDel } from "./kv.ts";
import { titleTokens, sameStory } from "./extractor.ts";
import { authSecret } from "./seal.ts";

/**
 * Opportunities students shared from Instagram, LinkedIn, WhatsApp and Facebook.
 *
 * A shared post is unvetted text from the internet, so nobody else sees it until an
 * admin (ADMIN_EMAILS) approves it, and three reports from different students hide it
 * again. Who shared or reported is kept only as a keyed hash, enough to count each
 * student once and never enough to recover the address.
 *
 * Storage: one hash field per listing (`community:items`), so two students sharing at
 * once can't overwrite each other's record, plus a set of sharer and reporter hashes
 * per listing.
 */

const ITEMS = "community:items";
const LEGACY_KEY = "community";
const sharersKey = (id: string) => `community:sharers:${id}`;
const reportersKey = (id: string) => `community:reporters:${id}`;
const KEEP_DAYS = 60;
/** Reports from this many different students hide a listing until an admin looks again. */
export const AUTO_HIDE_REPORTS = 3;

export type ShareStatus = "pending" | "approved" | "rejected" | "hidden";

export interface SharedRecord {
  opportunity: Opportunity;
  firstSharedAt: string;
  lastSharedAt: string;
  shares: number;
  status?: ShareStatus;
  reports?: number;
  reviewedAt?: string;
  reviewedBy?: string;
  /** The fact-checker's verdict; suspicious or fake posts are kept out of everyone's feed. */
  trust?: { verdict: string; score: number; at: string };
}

/** Keyed hash of an address: counts a student once without storing who they are. */
export function personHash(email: string): string {
  return createHmac("sha256", `community|${authSecret()}`).update(email.trim().toLowerCase()).digest("hex").slice(0, 32);
}

export function adminEmails(): string[] {
  return (process.env.ADMIN_EMAILS ?? "").split(",").map((e) => e.trim().toLowerCase()).filter(Boolean);
}
export function isAdmin(email: string | undefined | null): boolean {
  return Boolean(email) && adminEmails().includes(email!.trim().toLowerCase());
}

const live = (r: SharedRecord, now: Date) => {
  const today = now.toISOString().slice(0, 10);
  return (!r.opportunity.deadline || r.opportunity.deadline >= today) && Date.parse(r.lastSharedAt) >= now.getTime() - KEEP_DAYS * 86_400_000;
};

/** Every record, any status. Records saved before moderation existed come back as pending. */
export async function readAllShared(now = new Date()): Promise<SharedRecord[]> {
  const [hash, legacy] = await Promise.all([kvHGetAll<SharedRecord>(ITEMS), kvGet<SharedRecord[]>(LEGACY_KEY)]);
  const byId = new Map(Object.values(hash).map((r) => [r.opportunity.id, r]));
  if (Array.isArray(legacy)) {
    // One-time move from the old single-array key; those posts were never reviewed.
    for (const r of legacy) {
      if (byId.has(r.opportunity.id)) continue;
      const rec: SharedRecord = { ...r, status: "pending", reports: 0 };
      byId.set(r.opportunity.id, rec);
      await kvHSet(ITEMS, r.opportunity.id, rec);
    }
    await kvDel(LEGACY_KEY);
  }
  return [...byId.values()].filter((r) => live(r, now)).sort((a, b) => Date.parse(b.lastSharedAt) - Date.parse(a.lastSharedAt));
}

/** What other students see: approved by an admin, not reported away, and not flagged by the fact-checker. */
export async function readCommunity(now = new Date()): Promise<SharedRecord[]> {
  return (await readAllShared(now)).filter((r) => r.status === "approved" && !(r.trust && UNSAFE.has(r.trust.verdict)));
}

/**
 * Record that a student shared this listing. The same programme shared again counts that
 * student once; a later share may fill in a missing deadline, but never replaces the
 * apply link or anything else a reviewer may already have approved.
 */
export async function addShared(opp: Opportunity, sharerEmail: string, now = new Date()): Promise<SharedRecord> {
  const all = await readAllShared(now);
  const tokens = titleTokens(opp.title);
  const existing = all.find((r) => r.opportunity.id === opp.id || (sameStory(titleTokens(r.opportunity.title), tokens) && r.opportunity.org === opp.org));
  const id = existing?.opportunity.id ?? opp.id;
  await kvSAdd(sharersKey(id), personHash(sharerEmail));
  const shares = Math.max(1, (await kvSMembers(sharersKey(id))).length);
  let rec: SharedRecord;
  if (existing) {
    rec = { ...existing, shares, lastSharedAt: now.toISOString() };
    if (!rec.opportunity.deadline && opp.deadline && rec.status !== "approved") rec.opportunity = { ...rec.opportunity, deadline: opp.deadline };
  } else {
    rec = { opportunity: opp, firstSharedAt: now.toISOString(), lastSharedAt: now.toISOString(), shares, status: "pending", reports: 0 };
  }
  rec.opportunity = { ...rec.opportunity, shares };
  await kvHSet(ITEMS, id, rec);
  return rec;
}

/** A student flags a shared listing as a scam, wrong or expired. Enough reports hide it. */
export async function reportShared(id: string, reporterEmail: string): Promise<{ ok: boolean; hidden: boolean }> {
  const rec = await kvHGet<SharedRecord>(ITEMS, id);
  if (!rec) return { ok: false, hidden: false };
  await kvSAdd(reportersKey(id), personHash(reporterEmail));
  const reports = (await kvSMembers(reportersKey(id))).length;
  const hidden = reports >= AUTO_HIDE_REPORTS && rec.status === "approved";
  await kvHSet(ITEMS, id, { ...rec, reports, status: hidden ? "hidden" : rec.status });
  return { ok: true, hidden: hidden || rec.status === "hidden" };
}

/** Admin decision. Approving clears earlier reports so a listing gets a fresh start. */
export async function moderateShared(id: string, decision: "approve" | "reject" | "hide" | "delete", adminEmail: string, now = new Date()): Promise<SharedRecord | null> {
  const rec = await kvHGet<SharedRecord>(ITEMS, id);
  if (!rec) return null;
  if (decision === "delete") {
    await Promise.all([kvHDel(ITEMS, id), kvDel(sharersKey(id)), kvDel(reportersKey(id))]);
    return rec;
  }
  if (decision === "approve") await kvDel(reportersKey(id));
  const status: ShareStatus = decision === "approve" ? "approved" : decision === "reject" ? "rejected" : "hidden";
  const next: SharedRecord = { ...rec, status, reports: decision === "approve" ? 0 : rec.reports, reviewedAt: now.toISOString(), reviewedBy: personHash(adminEmail) };
  await kvHSet(ITEMS, id, next);
  return next;
}

/** Record the fact-checker's verdict on a shared post. */
export async function markTrust(id: string, trust: { verdict: string; score: number }, now = new Date()): Promise<void> {
  const rec = await kvHGet<SharedRecord>(ITEMS, id);
  if (!rec) return;
  await kvHSet(ITEMS, id, { ...rec, trust: { ...trust, at: now.toISOString() } });
}

export const UNSAFE = new Set(["suspicious", "fake"]);
/** Fact-checker verdicts that count as confirmed. */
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
