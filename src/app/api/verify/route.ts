import { currentSession } from "@/lib/auth";
import { friendlyError, friendlyDetail } from "@/lib/friendly";
import { currentProfile } from "@/lib/profile";
import { rateLimit, tooMany } from "@/lib/ratelimit";
import { verifyOpportunity } from "@/lib/verify";
import { markTrust, recordScam } from "@/lib/community";
import { updateMemory } from "@/lib/agent/memory";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Fact-check one opportunity. Streams each investigation step, then the verdict (NDJSON). */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const limit = await rateLimit(`verify:${session.email}`, 10, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const b = (await req.json().catch(() => ({}))) as { id?: string; title?: string; org?: string; applyUrl?: string; deadline?: string | null; amount?: string; postText?: string };
  const title = String(b.title ?? "").slice(0, 200).trim();
  if (!title) return Response.json({ error: "Nothing to check." }, { status: 400 });
  const opp = { title, org: String(b.org ?? "").slice(0, 120), applyUrl: String(b.applyUrl ?? "").slice(0, 500), deadline: typeof b.deadline === "string" && /^\d{4}-\d{2}-\d{2}$/.test(b.deadline) ? b.deadline : null, amount: String(b.amount ?? "").slice(0, 200) };
  const profile = await currentProfile();
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const send = (o: unknown) => {
        try {
          controller.enqueue(enc.encode(`${JSON.stringify(o)}\n`));
        } catch {}
      };
      try {
        const check = await verifyOpportunity({ opp, postText: String(b.postText ?? "").slice(0, 4000), lang: profile.language ?? "en", onStep: (s) => send({ type: "step", ...s, detail: friendlyDetail(s.detail) }) });
        await recordScam(title, check).catch(() => {});
        if (b.id) await markTrust(String(b.id), { verdict: check.verdict, score: check.score }).catch(() => {});
        await updateMemory(session.email, (m) => m.actions.push({ at: new Date().toISOString(), kind: "verify", text: `Fact-checked “${title}”: ${check.verdict.replace("_", " ")}`, oppId: b.id, by: "chat" })).catch(() => {});
        send({ type: "result", check });
      } catch (e) {
        send({ type: "error", message: friendlyError(e) });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store" } });
}
