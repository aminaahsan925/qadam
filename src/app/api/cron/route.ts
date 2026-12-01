import { NextResponse } from "next/server";
import { runDiscovery } from "@/lib/discovery";
import { runReminders } from "@/lib/reminders";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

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
  const reminders = await runReminders({ now, origin: host ? `https://${host}` : undefined }).catch((e) => ({ error: (e as Error).message }));
  return NextResponse.json({
    ok: true,
    at: now.toISOString(),
    discovery: { newItems: d.newItems, total: d.state.items.length, errors: d.errors, ms: d.run.ms },
    reminders,
  });
}
