import { NextResponse } from "next/server";
import { healthReport } from "@/lib/health";

export const dynamic = "force-dynamic";

/** Machine-readable system status. 503 only when a core check is down. */
export async function GET(req: Request) {
  const report = await healthReport({ forceGemini: new URL(req.url).searchParams.get("refresh") === "1" });
  return NextResponse.json(report, { status: report.status === "down" ? 503 : 200, headers: { "cache-control": "no-store" } });
}
