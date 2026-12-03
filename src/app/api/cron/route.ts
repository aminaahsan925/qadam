import { NextResponse } from "next/server";
import { runDiscovery } from "@/lib/discovery";
import { runReminders } from "@/lib/reminders";
import { runDailyAgents } from "@/lib/agent/daily";
import { allOpportunities } from "@/lib/discovery";
import { OPPORTUNITIES } from "@/lib/opportunities";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Daily run (Vercel Cron, 06:00 UTC): sweep every source, let the agent act
 * for each student (prepare plans for new matches, nudge closing deadlines,
 * message them), then send deadline reminders to everyone else.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  const now = new Date();
  const d = await runDiscovery(now, { trigger: "cron" });
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const origin = host ? `https://${host}` : undefined;
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const agent = await runDailyAgents({ now, opportunities, origin }).catch((e) => ({ error: (e as Error).message }));
  const reminders = await runReminders({ now, origin: host ? `https://${host}` : undefined }).catch((e) => ({ error: (e as Error).message }));
  return NextResponse.json({
    ok: true,
    at: now.toISOString(),
    discovery: { newItems: d.newItems, total: d.state.items.length, errors: d.errors, ms: d.run.ms },
    agent,
    reminders,
  });
}
