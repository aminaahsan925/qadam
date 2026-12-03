import { NextResponse } from "next/server";
import { runDiscovery } from "@/lib/discovery";
import { runReminders } from "@/lib/reminders";
import { log } from "@/lib/log";
import { runDailyAgents } from "@/lib/agent/daily";
import { allOpportunities } from "@/lib/discovery";
import { OPPORTUNITIES } from "@/lib/opportunities";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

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
  const agent = await runDailyAgents({ now, opportunities, origin }).catch((e) => {
    log.error("cron.agents", e);
    return { error: (e as Error).message };
  });
  const reminders = await runReminders({ now, origin }).catch((e) => {
    log.error("cron.reminders", e);
    return { error: (e as Error).message };
  });
  log.info("cron.done", { newItems: d.newItems, sourceErrors: d.errors.length, ms: d.run.ms, ...("sent" in reminders ? { sent: reminders.sent, remindErrors: reminders.errors, unfinished: reminders.unfinished } : {}) });
  for (const err of d.errors) log.warn("cron.source_failed", { detail: err.slice(0, 200) });
  return NextResponse.json({
    ok: true,
    at: now.toISOString(),
    discovery: { newItems: d.newItems, total: d.state.items.length, errors: d.errors, ms: d.run.ms },
    agent,
    reminders,
  });
}
