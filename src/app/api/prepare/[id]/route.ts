import { NextResponse } from "next/server";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { allOpportunities } from "@/lib/discovery";
import { currentSession } from "@/lib/auth";
import { currentProfile } from "@/lib/profile";
import { makePlan } from "@/lib/prepare";
import { aiGuard } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const refresh = new URL(req.url).searchParams.get("refresh") === "1";
  if (refresh) {
    const blocked = await aiGuard(session.email, "prepare", 6, 60_000);
    if (blocked) return blocked;
  }
  const { id } = await params;
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const opp = opportunities.find((o) => o.id === id);
  if (!opp) return NextResponse.json({ error: "This opportunity is no longer in the feed." }, { status: 404 });
  const plan = await makePlan(await currentProfile(), opp, { owner: session.email, refresh });
  return NextResponse.json({ plan, opportunity: { id: opp.id, title: opp.title, type: opp.type } });
}
