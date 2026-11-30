import { NextResponse } from "next/server";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { rankFeed } from "@/lib/matcher";
import { currentSession } from "@/lib/auth";
import { currentProfile } from "@/lib/profile";
import { allOpportunities } from "@/lib/discovery";

export const dynamic = "force-dynamic";

export async function GET() {
  if (!(await currentSession())) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const feed = rankFeed(await currentProfile(), opportunities, new Date());
  return NextResponse.json({ count: feed.length, eligible: feed.filter((m) => m.eligible).length, feed });
}
