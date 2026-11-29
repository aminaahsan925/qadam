import { NextResponse } from "next/server";
import { CREW, runCrew } from "@/agents";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { currentUser } from "@/lib/auth";
import { getProfile } from "@/lib/store";
import { promises as fs } from "fs";
import path from "path";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

function sseLine(obj: unknown) {
  return `data: ${JSON.stringify(obj)}\n\n`;
}

export async function POST(_req: Request) {
  const user = await currentUser();
  const profile = user?.profile ?? (await getProfile());
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      controller.enqueue(encoder.encode(sseLine({ type: "crew", agents: CREW.map((a) => a.meta) })));
      const { transcript, ctx } = await runCrew(
        CREW,
        { profile, now: new Date(), curated: OPPORTUNITIES },
        (ev) => controller.enqueue(encoder.encode(sseLine({ type: "event", ev }))),
      );

      // Persist the zip so the Download button can pick it up.
      if (ctx.zipBytes) {
        try {
          await fs.mkdir(path.join(process.cwd(), "data"), { recursive: true });
          await fs.writeFile(path.join(process.cwd(), "data", "last-crew.zip"), Buffer.from(ctx.zipBytes));
        } catch { /* Vercel: read-only FS, zip served inline via POST summary */ }
      }

      controller.enqueue(
        encoder.encode(
          sseLine({
            type: "done",
            summary: {
              scanned: ctx.opportunities.length,
              matches: ctx.matches.filter((m) => m.eligible).length,
              queued: ctx.priority.length,
              drafted: ctx.drafts.length,
              zipBytes: ctx.zipBytes?.byteLength ?? 0,
            },
            transcript,
          }),
        ),
      );
      controller.close();
    },
  });

  return new NextResponse(stream, { headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform" } });
}

// GET returns the last zip for download
export async function GET() {
  try {
    const buf = await fs.readFile(path.join(process.cwd(), "data", "last-crew.zip"));
    return new NextResponse(new Uint8Array(buf), {
      headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="qadam-crew-run.zip"` },
    });
  } catch {
    return NextResponse.json({ error: "No crew run yet — run the crew first." }, { status: 404 });
  }
}
