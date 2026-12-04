import { after } from "next/server";
import { redirect } from "next/navigation";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { rankFeed } from "@/lib/matcher";
import { allOpportunities, readDiscovery, isStale, runDiscovery } from "@/lib/discovery";
import { SOURCES } from "@/lib/sources";
import { readQueue, runAutoApply, isApplied } from "@/lib/autoapply";
import { currentSession } from "@/lib/auth";
import { profileFor } from "@/lib/profile";
import FeedShell from "./FeedShell";
import { readMemory } from "@/lib/agent/memory";
import { runDailyAgent } from "@/lib/agent/daily";
import { readScams } from "@/lib/community";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export default async function FeedPage() {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  const record = await profileFor(session);
  if (!record.own) redirect("/onboarding");
  const profile = record.profile;
  const now = new Date();

  const discoveryState = await readDiscovery();
  // Stale-while-revalidate: show what we have now, sweep the feeds after the response.
  if (isStale(discoveryState, now)) {
    after(async () => {
      await runDiscovery(new Date(), { trigger: "auto" }).catch(() => {});
    });
  }

  const { opportunities, discovered } = await allOpportunities(OPPORTUNITIES);
  // Prepare packs for anything new since the last run; deterministic and fast (no AI calls).
  let queue = await readQueue(session.email);
  const lastSweep = discoveryState.runs[0]?.at;
  if (!queue.lastRunAt || (lastSweep && lastSweep > queue.lastRunAt) || (record.updatedAt && record.updatedAt > queue.lastRunAt)) {
    queue = (await runAutoApply({ owner: session.email, profile, now, opportunities })).queue;
  }

  const feed = rankFeed(profile, opportunities, now);
  const eligible = feed.filter((m) => m.eligible);
  const liveIds = new Set(discovered.map((d) => d.opportunity.id));
  const submittedIds = new Set(queue.records.filter((r) => isApplied(r.status)).map((r) => r.id));

  const matches = eligible.map((m) => ({
    id: m.opportunity.id,
    title: m.opportunity.title,
    org: m.opportunity.org,
    type: m.opportunity.type,
    amount: m.opportunity.amount,
    summary: m.opportunity.summary,
    score: m.score,
    daysLeft: m.daysLeft,
    reasons: m.reasons.slice(0, 3),
    matchedSkills: m.matchedSkills,
    deadline: m.opportunity.deadline,
    country: m.opportunity.hostCountry ?? m.opportunity.countries[0] ?? "Global",
    isLive: liveIds.has(m.opportunity.id),
    shares: m.opportunity.verified === "shared" ? m.opportunity.shares ?? 1 : undefined,
    submitted: submittedIds.has(m.opportunity.id),
    confirmed: m.confirmed,
    deadlineNote: m.opportunity.deadlineNote,
    lastVerifiedAt: m.opportunity.lastVerifiedAt,
  }));
  const ineligible = feed.filter((m) => !m.eligible).map((m) => ({ id: m.opportunity.id, title: m.opportunity.title, blockers: m.blockers }));

  const stats = {
    matches: eligible.length,
    prepared: queue.records.length,
    best: eligible[0]?.score ?? 0,
    closingSoon: eligible.filter((m) => m.daysLeft !== null && m.daysLeft <= 30).length,
    totalScanned: opportunities.length,
    discoveredCount: discovered.length,
    sources: SOURCES.length,
  };
  // The agent works for the student when they've been away a day (no message: they're here).
  const memory = await readMemory(session.email);
  if (!memory.lastDailyAt || now.getTime() - Date.parse(memory.lastDailyAt) > 20 * 3_600_000) {
    after(async () => {
      await runDailyAgent(session.email, { opportunities, profile, send: false }).catch(() => {});
    });
  }
  const agentLog = memory.actions.slice(-6).reverse().map((a) => ({ at: a.at, text: a.text, by: a.by, oppId: a.oppId }));
  const scamLog = await readScams().catch(() => []);
  const scams = { count: scamLog.reduce((n, r) => n + r.count, 0), latest: scamLog[0] ? { title: scamLog[0].title, verdict: scamLog[0].verdict } : undefined };
  const runs = discoveryState.runs.slice(0, 6).map((r) => ({ at: r.at, found: r.found, errors: r.errors.length }));

  return (
    <FeedShell
      session={session}
      firstName={(profile.name || session.name).split(" ")[0]}
      stats={stats}
      matches={matches}
      ineligible={ineligible}
      runs={runs}
      queueThreshold={queue.threshold}
      queueCount={queue.records.length}
      onboarded={record.own}
      agentLog={agentLog}
      scams={scams}
    />
  );
}
