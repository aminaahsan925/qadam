import { NextResponse } from "next/server";
import { runAutoApply, readQueue, buildQueueZip, markSubmitted } from "@/lib/autoapply";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request) {
  const format = new URL(req.url).searchParams.get("format");
  if (format === "zip") {
    const bytes = await buildQueueZip();
    return new NextResponse(Buffer.from(bytes), {
      headers: {
        "content-type": "application/zip",
        "content-disposition": `attachment; filename="khamyabi-applications.zip"`,
      },
    });
  }
  return NextResponse.json(await readQueue());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  if (body.action === "mark") {
    return NextResponse.json(await markSubmitted(body.id, body.status));
  }
  const r = await runAutoApply();
  return NextResponse.json({ ok: true, prepared: r.prepared, total: r.queue.records.length });
}
