import { NextResponse } from "next/server";
import { cachedPing } from "@/lib/health";
import { currentSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/**
 * Live Gemini check. Each check is a real (billed) model call, so it is limited
 * to signed-in students or the cron secret, and shares one cached result.
 */
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET?.trim();
  const byCron = Boolean(secret && req.headers.get("authorization") === `Bearer ${secret}`);
  if (!byCron && !(await currentSession())) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const force = new URL(req.url).searchParams.get("refresh") === "1";
  return NextResponse.json(await cachedPing(force), { headers: { "cache-control": "no-store" } });
}
