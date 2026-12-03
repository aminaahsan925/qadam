import { NextResponse } from "next/server";
import { runDiscovery } from "@/lib/discovery";
import { runReminders } from "@/lib/reminders";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

/**
 * Daily sweep (Vercel Cron, 06:00 UTC). Pulls every source into the shared
 * store. Each student's packs are then prepared the next time they open the
 * feed, against their own profile.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  const now = new Date();
  const d = await runDiscovery(now, { trigger: "cron" });
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const reminders = await runReminders({ now, origin: host ? `https://${host}` : undefined }).catch((e) => {
    log.error("cron.reminders", e);
    return { error: (e as Error).message };
  });
  log.info("cron.done", { newItems: d.newItems, sourceErrors: d.errors.length, ms: d.run.ms, ...("sent" in reminders ? { sent: reminders.sent, remindErrors: reminders.errors, unfinished: reminders.unfinished } : {}) });
  for (const err of d.errors) log.warn("cron.source_failed", { detail: err.slice(0, 200) });
  return NextResponse.json({
    ok: true,
    at: now.toISOString(),
    discovery: { newItems: d.newItems, total: d.state.items.length, errors: d.errors, ms: d.run.ms },
    reminders,
  });
}
