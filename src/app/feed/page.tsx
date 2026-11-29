import { OPPORTUNITIES } from "@/lib/opportunities";
import { rankFeed } from "@/lib/matcher";
import { getProfile } from "@/lib/store";
import { allOpportunities, readDiscovery } from "@/lib/discovery";
import { readQueue } from "@/lib/autoapply";
import { currentSession, currentUser } from "@/lib/auth";
import { redirect } from "next/navigation";
import FeedShell from "./FeedShell";

export const dynamic = "force-dynamic";

export default async function FeedPage() {
  const session = await currentSession();
  if (!session) redirect("/sign-in");
  const user = await currentUser();
  const profile = user?.profile ?? (await getProfile());
  const { opportunities, discovered } = await allOpportunities(OPPORTUNITIES);
  const discoveryState = await readDiscovery();
  const queue = await readQueue();
  const feed = rankFeed(profile, opportunities, new Date());
  const eligible = feed.filter((m) => m.eligible);
  const closingSoon = eligible.filter((m) => m.daysLeft !== null && m.daysLeft <= 30).length;
  const best = eligible[0]?.score ?? 0;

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
    country: m.opportunity.countries[0] ?? "Global",
    isLive: new Set(discovered.map((d) => d.opportunity.id)).has(m.opportunity.id),
  }));
  const ineligible = feed.filter((m) => !m.eligible).map((m) => ({
    id: m.opportunity.id,
    title: m.opportunity.title,
    blockers: m.blockers,
  }));

  const firstName = session.name.split(" ")[0];
  const stats = {
    matches: eligible.length,
    prepared: queue.records.length,
    best,
    closingSoon,
    totalScanned: opportunities.length,
    discoveredCount: discovered.length,
  };
  const runs = discoveryState.runs.slice(0, 6).map((r) => ({
    at: r.at,
    found: r.found,
    errors: r.errors.length,
  }));

  return (
    <FeedShell
      session={session}
      firstName={firstName}
      stats={stats}
      matches={matches}
      ineligible={ineligible}
      runs={runs}
      queueThreshold={queue.threshold}
      queueCount={queue.records.length}
      onboarded={user?.onboarded ?? false}
    />
  );
}
