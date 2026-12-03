import { NextResponse } from "next/server";
import { friendlyError } from "@/lib/friendly";
import { CREW, runCrew } from "@/agents";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { allOpportunities } from "@/lib/discovery";
import { runAutoApply } from "@/lib/autoapply";
import { currentSession } from "@/lib/auth";
import { currentProfile } from "@/lib/profile";
import { kvGet, kvSet } from "@/lib/kv";
import { rateLimit, tooMany } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const zipKey = (email: string) => `crewzip:${email.toLowerCase()}`;
const sseLine = (obj: unknown) => `data: ${JSON.stringify(obj)}\n\n`;

export async function POST() {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in to run the crew." }, { status: 401 });
  const limit = rateLimit(`crew:${session.email}`, 3, 5 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);

  const profile = await currentProfile();
  const { opportunities, discovered } = await allOpportunities(OPPORTUNITIES);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let open = true;
      const send = (obj: unknown) => {
        if (!open) return;
        try {
          controller.enqueue(encoder.encode(sseLine(obj)));
        } catch {
          open = false; // client went away; keep working so the results are still saved
        }
      };
      send({ type: "crew", agents: CREW.map((a) => a.meta) });
      try {
        const now = new Date();
        const { transcript, ctx, ms } = await runCrew(
          CREW,
          { profile, now, curated: OPPORTUNITIES, opportunities, discoveredIds: new Set(discovered.map((d) => d.opportunity.id)), owner: session.email },
          (ev) => send({ type: "event", ev }),
        );
        if (ctx.zipBytes) await kvSet(zipKey(session.email), Buffer.from(ctx.zipBytes).toString("base64"), 86_400);
        const queue = await runAutoApply({ owner: session.email, profile, now, opportunities: ctx.opportunities });
        send({
          type: "done",
          summary: {
            scanned: ctx.opportunities.length,
            matches: ctx.matches.filter((m) => m.eligible).length,
            queued: ctx.priority.length,
            drafted: ctx.drafts.length,
            prepared: queue.queue.records.length,
            zipBytes: ctx.zipBytes?.byteLength ?? 0,
            ms,
          },
          transcript,
        });
      } catch (e) {
        send({ type: "error", error: friendlyError(e) });
      } finally {
        if (open) {
          try {
            controller.close();
          } catch {}
        }
      }
    },
  });

  return new NextResponse(stream, {
    headers: { "content-type": "text/event-stream; charset=utf-8", "cache-control": "no-cache, no-transform", "x-accel-buffering": "no" },
  });
}

/** Download the zip from this student's latest crew run. */
export async function GET() {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const b64 = await kvGet<string>(zipKey(session.email));
  if (!b64) return NextResponse.json({ error: "No crew run yet — run the crew first." }, { status: 404 });
  return new NextResponse(new Uint8Array(Buffer.from(b64, "base64")), {
    headers: { "content-type": "application/zip", "content-disposition": `attachment; filename="qadam-crew-run.zip"` },
  });
}
