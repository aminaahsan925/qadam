import { currentSession } from "@/lib/auth";
import { currentProfile } from "@/lib/profile";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { allOpportunities } from "@/lib/discovery";
import { rateLimit, tooMany } from "@/lib/ratelimit";
import { runDailyAgent } from "@/lib/agent/daily";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Run the student's daily agent now (what the 06:00 job does), and message them if they opted in. */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const limit = await rateLimit(`daily:${session.email}`, 3, 10 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const r = await runDailyAgent(session.email, { opportunities, profile: await currentProfile(), origin: host ? `https://${host}` : undefined });
  return Response.json({ acted: r.acted, message: r.message, sent: r.sent });
}
