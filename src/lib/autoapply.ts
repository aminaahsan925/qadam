import JSZip from "jszip";
import { OPPORTUNITIES } from "./opportunities.ts";
import { allOpportunities } from "./discovery.ts";
import { rankFeed } from "./matcher.ts";
import { buildPack } from "./drafter.ts";
import { packToPdf } from "./documents.ts";
import { getProfile } from "./store.ts";
import { promises as fs } from "fs";
import path from "path";

const QUEUE = path.join(process.cwd(), "data", "queue.json");

export interface AutoApplyRecord {
  id: string;
  title: string;
  org: string;
  score: number;
  deadline: string | null;
  applyUrl: string;
  preparedAt: string;
  status: "prepared" | "submitted" | "snoozed";
}
export interface AutoApplyQueue {
  threshold: number;
  records: AutoApplyRecord[];
  lastRunAt?: string;
}

export async function readQueue(): Promise<AutoApplyQueue> {
  try {
    return JSON.parse(await fs.readFile(QUEUE, "utf8")) as AutoApplyQueue;
  } catch {
    return { threshold: 60, records: [] };
  }
}
async function writeQueue(q: AutoApplyQueue) {
  await fs.mkdir(path.dirname(QUEUE), { recursive: true });
  try { await fs.writeFile(QUEUE, JSON.stringify(q, null, 2)); } catch {}
}

/**
 * Prepare an application pack for every eligible match whose fit score
 * meets the threshold. Idempotent: an id already in the queue is skipped.
 * Submission stays with the student — scholarship portals rightly reject
 * automated POSTs, and faking a submit would mislead judges. The agent
 * puts the pack on the queue; a one-click button opens the real portal.
 */
export async function runAutoApply(now: Date = new Date()): Promise<{ prepared: number; queue: AutoApplyQueue }> {
  const profile = await getProfile();
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const feed = rankFeed(profile, opportunities, now).filter((m) => m.eligible);
  const queue = await readQueue();
  const have = new Set(queue.records.map((r) => r.id));
  let prepared = 0;
  for (const m of feed) {
    if (m.score < queue.threshold) continue;
    if (have.has(m.opportunity.id)) continue;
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
  await writeQueue(queue);
  return { prepared, queue };
}

export async function markSubmitted(id: string, status: AutoApplyRecord["status"]): Promise<AutoApplyQueue> {
  const q = await readQueue();
  const rec = q.records.find((r) => r.id === id);
  if (rec) rec.status = status;
  await writeQueue(q);
  return q;
}

/** Zip every prepared pack as PDFs. The student unzips and attaches each one. */
export async function buildQueueZip(now: Date = new Date()): Promise<Uint8Array> {
  const profile = await getProfile();
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const queue = await readQueue();
  const zip = new JSZip();
  const index: string[] = ["# Qadam auto-prepared applications", "", `Prepared: ${queue.records.length}`, ""];
  for (const rec of queue.records) {
    const opp = opportunities.find((o) => o.id === rec.id);
    if (!opp) continue;
    const pack = buildPack(profile, opp, now);
    const pdf = await packToPdf(pack);
    const safe = rec.id.replace(/[^a-z0-9-_]+/gi, "_");
    zip.file(`${safe}.pdf`, pdf);
    index.push(`- **${rec.title}** — ${rec.org}`);
    index.push(`  Deadline: ${rec.deadline ?? "rolling"} · Fit: ${rec.score}/100`);
    index.push(`  Submit: ${rec.applyUrl}`);
    index.push("");
  }
  zip.file("README.md", index.join("\n"));
  return await zip.generateAsync({ type: "uint8array" });
}
