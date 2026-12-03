import { NextResponse } from "next/server";
import { runDiscovery, readDiscovery } from "@/lib/discovery";
import { currentSession } from "@/lib/auth";
import { rateLimit, tooMany } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function cronAuthorised(req: Request): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  return req.headers.get("authorization") === `Bearer ${secret}` || new URL(req.url).searchParams.get("secret") === secret;
}

export async function GET() {
  const s = await readDiscovery();
  return NextResponse.json({ runs: s.runs.slice(0, 5), count: s.items.length });
}

/** A signed-in student ("Pull new") or the cron job can trigger a sweep. */
export async function POST(req: Request) {
  const cron = cronAuthorised(req);
  const session = cron ? null : await currentSession();
  if (!cron && !session) return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  if (session) {
    const limit = await rateLimit(`discover:${session.email}`, 4, 60_000);
    if (!limit.ok) return tooMany(limit.retryAfterSec);
  }
  const r = await runDiscovery(new Date(), { trigger: cron ? "cron" : "manual" });
  return NextResponse.json({
    ok: true,
    newItems: r.newItems,
    total: r.state.items.length,
    errors: r.errors,
    sources: r.run.sources?.map((s) => ({ name: s.name, ok: s.ok, kept: s.kept, ms: s.ms, error: s.error })),
    ms: r.run.ms,
  });
}
