import { NextResponse } from "next/server";
import { healthReport } from "@/lib/health";
import { currentSession } from "@/lib/auth";

export const dynamic = "force-dynamic";

/** Machine-readable system status. 503 only when a core check is down. */
export async function GET(req: Request) {
  const report = await healthReport({ forceGemini: new URL(req.url).searchParams.get("refresh") === "1" });
  // Raw provider errors can include Google Cloud project details; only signed-in users see them.
  if (!(await currentSession())) for (const c of report.checks) if (c.status !== "ok") delete c.detail;
  return NextResponse.json(report, { status: report.status === "down" ? 503 : 200, headers: { "cache-control": "no-store" } });
}
