import type { Opportunity, Profile } from "./types.ts";
import { OPPORTUNITIES } from "./opportunities.ts";
import { allOpportunities } from "./discovery.ts";
import { rankFeed } from "./matcher.ts";
import { buildPack } from "./drafter.ts";
import { packToPdf } from "./documents.ts";
import { writeStatement } from "./writer.ts";
import { kvGet, kvSet } from "./kv.ts";

export interface AutoApplyRecord {
  id: string;
  title: string;
  org: string;
  score: number;
  deadline: string | null;
  applyUrl: string;
  preparedAt: string;
  status: AppStatus;
  submittedAt?: string;
  /** When the status last changed after submission (interview, result). */
  updatedAt?: string;
}

/** Where an application is. Everything from "submitted" on means the student has applied. */
export const STATUSES = ["prepared", "snoozed", "submitted", "interview", "accepted", "rejected"] as const;
export type AppStatus = (typeof STATUSES)[number];
export const isApplied = (s: AppStatus) => s === "submitted" || s === "interview" || s === "accepted" || s === "rejected";
export interface AutoApplyQueue {
  threshold: number;
  records: AutoApplyRecord[];
  lastRunAt?: string;
}

const DEFAULT_THRESHOLD = 60;
const key = (owner: string) => `queue:${owner.toLowerCase()}`;

export async function readQueue(owner: string): Promise<AutoApplyQueue> {
  const q = await kvGet<AutoApplyQueue>(key(owner), { fresh: true });
  return q && Array.isArray(q.records) ? q : { threshold: DEFAULT_THRESHOLD, records: [] };
}

async function writeQueue(owner: string, q: AutoApplyQueue) {
  await kvSet(key(owner), q);
}

/**
 * Prepare an application pack for every eligible match at or above the fit
 * threshold. Idempotent: an id already in the queue is skipped, and closed
 * deadlines are dropped. Submission stays with the student — portals reject
 * automated POSTs, and the student writes and submits each application themselves.
 */
export async function runAutoApply(input: { owner: string; profile: Profile; now?: Date; opportunities?: Opportunity[] }): Promise<{ prepared: number; queue: AutoApplyQueue }> {
  const now = input.now ?? new Date();
  const opportunities = input.opportunities ?? (await allOpportunities(OPPORTUNITIES)).opportunities;
  // Only listings where who-can-apply is known get a pack prepared automatically.
  const feed = rankFeed(input.profile, opportunities, now).filter((m) => m.eligible && m.confirmed);
  const queue = await readQueue(input.owner);
  const today = now.toISOString().slice(0, 10);
  queue.records = queue.records.filter((r) => !r.deadline || r.deadline >= today || isApplied(r.status));
  const have = new Set(queue.records.map((r) => r.id));
  let prepared = 0;
  for (const m of feed) {
    if (m.score < queue.threshold || have.has(m.opportunity.id)) continue;
    queue.records.unshift({
      id: m.opportunity.id,
      title: m.opportunity.title,
      org: m.opportunity.org,
      score: m.score,
      deadline: m.opportunity.deadline,
      applyUrl: m.opportunity.applyUrl,
      preparedAt: now.toISOString(),
      status: "prepared",
    });
    prepared += 1;
  }
  queue.lastRunAt = now.toISOString();
  await writeQueue(input.owner, queue);
  return { prepared, queue };
}

/** Set an application's status; adds it to the student's tracker if the agent hadn't queued it. */
export async function markSubmitted(owner: string, id: string, status: AutoApplyRecord["status"], opp?: Opportunity, now = new Date()): Promise<AutoApplyQueue> {
  if (!STATUSES.includes(status)) return readQueue(owner);
  const q = await readQueue(owner);
  let rec = q.records.find((r) => r.id === id);
  if (!rec && opp) {
    rec = { id: opp.id, title: opp.title, org: opp.org, score: 0, deadline: opp.deadline, applyUrl: opp.applyUrl, preparedAt: now.toISOString(), status: "prepared" };
    q.records.unshift(rec);
  }
  if (rec) {
    rec.status = status;
    if (!isApplied(status)) rec.submittedAt = undefined;
    else if (!rec.submittedAt) rec.submittedAt = now.toISOString();
    rec.updatedAt = now.toISOString();
  }
  await writeQueue(owner, q);
  return q;
}
