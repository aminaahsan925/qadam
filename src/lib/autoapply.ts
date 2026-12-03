import JSZip from "jszip";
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
  status: "prepared" | "submitted" | "snoozed";
  submittedAt?: string;
}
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
 * automated POSTs, so the agent stops at ready-to-submit.
 */
export async function runAutoApply(input: { owner: string; profile: Profile; now?: Date; opportunities?: Opportunity[] }): Promise<{ prepared: number; queue: AutoApplyQueue }> {
  const now = input.now ?? new Date();
  const opportunities = input.opportunities ?? (await allOpportunities(OPPORTUNITIES)).opportunities;
  // Only listings where who-can-apply is known get a pack prepared automatically.
  const feed = rankFeed(input.profile, opportunities, now).filter((m) => m.eligible && m.confirmed);
  const queue = await readQueue(input.owner);
  const today = now.toISOString().slice(0, 10);
  queue.records = queue.records.filter((r) => !r.deadline || r.deadline >= today || r.status === "submitted");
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
  if (!["prepared", "submitted", "snoozed"].includes(status)) return readQueue(owner);
  const q = await readQueue(owner);
  let rec = q.records.find((r) => r.id === id);
  if (!rec && opp) {
    rec = { id: opp.id, title: opp.title, org: opp.org, score: 0, deadline: opp.deadline, applyUrl: opp.applyUrl, preparedAt: now.toISOString(), status: "prepared" };
    q.records.unshift(rec);
  }
  if (rec) {
    rec.status = status;
    rec.submittedAt = status === "submitted" ? now.toISOString() : undefined;
  }
  await writeQueue(owner, q);
  return q;
}

/** Zip every prepared pack as a PDF, reusing statements already written for this student. */
export async function buildQueueZip(input: { owner: string; profile: Profile; now?: Date }): Promise<Uint8Array> {
  const now = input.now ?? new Date();
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const queue = await readQueue(input.owner);
  const zip = new JSZip();
  const index: string[] = ["# Qadam auto-prepared applications", "", `Prepared: ${queue.records.length}`, ""];
  for (const rec of queue.records) {
    const opp = opportunities.find((o) => o.id === rec.id);
    if (!opp) continue;
    const written = await writeStatement(input.profile, opp, { cacheScope: input.owner, cacheOnly: true });
    const pdf = await packToPdf(buildPack(input.profile, opp, now, written.statement, written.model));
    zip.file(`${rec.id.replace(/[^a-z0-9-_]+/gi, "_")}.pdf`, pdf);
    index.push(`- **${rec.title}** — ${rec.org}`, `  Deadline: ${rec.deadline ?? "see listing"} · Fit: ${rec.score}/100`, `  Submit: ${rec.applyUrl}`, "");
  }
  zip.file("README.md", index.join("\n"));
  return zip.generateAsync({ type: "uint8array" });
}
