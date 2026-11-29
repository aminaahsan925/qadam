import { NextResponse } from "next/server";
import { runDiscovery } from "@/lib/discovery";
import { runAutoApply } from "@/lib/autoapply";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

/**
 * Daily agent run. Vercel Cron hits this at 06:00 UTC.
 *
 *   1. Pulls new opportunities from every configured RSS source.
 *   2. Re-ranks the merged feed against the student profile.
 *   3. Prepares an application pack for every eligible match above the
 *      fit-score threshold (default 60), and adds it to the queue.
 */
export async function GET(req: Request) {
  const auth = req.headers.get("authorization");
  const secret = process.env.CRON_SECRET;
  if (secret && auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  const now = new Date();
  const d = await runDiscovery(now);
  const a = await runAutoApply(now);
  return NextResponse.json({
    ok: true,
    at: now.toISOString(),
    discovery: { newItems: d.newItems, errors: d.errors, total: d.state.items.length },
    autoApply: { prepared: a.prepared, total: a.queue.records.length },
  });
}
