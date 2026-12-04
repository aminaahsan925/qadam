import { NextResponse } from "next/server";
import { friendlyError } from "@/lib/friendly";
import { CREW, runCrew } from "@/agents";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { allOpportunities } from "@/lib/discovery";
import { runAutoApply } from "@/lib/autoapply";
import { currentSession } from "@/lib/auth";
import { currentProfile } from "@/lib/profile";
import { aiGuard } from "@/lib/ratelimit";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const sseLine = (obj: unknown) => `data: ${JSON.stringify(obj)}\n\n`;

export async function POST() {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in to run the crew." }, { status: 401 });
  const blocked = await aiGuard(session.email, "crew", 3, 5 * 60_000);
  if (blocked) return blocked;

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
        const queue = await runAutoApply({ owner: session.email, profile, now, opportunities: ctx.opportunities });
        send({
          type: "done",
          summary: {
            scanned: ctx.opportunities.length,
            matches: ctx.matches.filter((m) => m.eligible).length,
            queued: ctx.priority.length,
            drafted: ctx.drafts.length,
            prepared: queue.queue.records.length,
            ms,
          },
          transcript,
        });
      } catch (e) {
        log.error("agents.run", e);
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
