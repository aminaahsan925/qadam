import { NextResponse } from "next/server";
import { healthReport } from "@/lib/health";
import { currentSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Machine-readable system status. 503 only when a core check is down. */
export async function GET(req: Request) {
  const session = await currentSession();
  // A forced re-check is a real Gemini call: only signed-in users can trigger one.
  const report = await healthReport({ forceGemini: new URL(req.url).searchParams.get("refresh") === "1" && Boolean(session) });
  // Raw provider errors can include Google Cloud project details; only signed-in users see them.
  if (!session) for (const c of report.checks) if (c.status !== "ok") delete c.detail;
  return NextResponse.json(report, { status: report.status === "down" ? 503 : 200, headers: { "cache-control": "no-store" } });
}
