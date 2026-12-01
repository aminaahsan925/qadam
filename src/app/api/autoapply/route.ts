import { NextResponse } from "next/server";
import { runAutoApply, readQueue, buildQueueZip, markSubmitted, type AutoApplyRecord } from "@/lib/autoapply";
import { currentSession } from "@/lib/auth";
import { currentProfile } from "@/lib/profile";
import { allOpportunities } from "@/lib/discovery";
import { OPPORTUNITIES } from "@/lib/opportunities";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (new URL(req.url).searchParams.get("format") === "zip") {
    const bytes = await buildQueueZip({ owner: session.email, profile: await currentProfile() });
    return new NextResponse(Buffer.from(bytes), {
      headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="qadam-applications.zip"` },
    });
  }
  return NextResponse.json(await readQueue(session.email));
}

export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { action?: string; id?: string; status?: AutoApplyRecord["status"] };
  if (body.action === "mark" && body.id && body.status) {
    const { opportunities } = await allOpportunities(OPPORTUNITIES);
    const opp = opportunities.find((o) => o.id === body.id);
    const q = await markSubmitted(session.email, body.id, body.status, opp);
    return NextResponse.json({ ok: true, record: q.records.find((r) => r.id === body.id) ?? null });
  }
  const r = await runAutoApply({ owner: session.email, profile: await currentProfile() });
  return NextResponse.json({ ok: true, prepared: r.prepared, total: r.queue.records.length });
}
