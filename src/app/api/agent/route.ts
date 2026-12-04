import { currentSession } from "@/lib/auth";
import { friendlyError } from "@/lib/friendly";
import { currentProfile } from "@/lib/profile";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { allOpportunities } from "@/lib/discovery";
import { rateLimit, tooMany } from "@/lib/ratelimit";
import { runAgent, type ChatTurn } from "@/lib/agent/loop";
import type { AgentEvent } from "@/lib/agent/tools";

export const dynamic = "force-dynamic";
export const maxDuration = 120;

const MAX_ATTACHMENT = 7_000_000; // base64 characters (~5 MB file)

function origin(req: Request) {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : new URL(req.url).origin;
}

/**
 * The agent: streams newline-delimited JSON events (steps, cards, the reply)
 * while Gemini decides which tools to use.
 */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return Response.json({ error: "Sign in to talk to Qadam." }, { status: 401 });
  const limit = await rateLimit(`agent:${session.email}`, 12, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);

  const body = (await req.json().catch(() => ({}))) as { messages?: unknown; attachment?: { mimeType?: string; data?: string; name?: string } };
  const messages: ChatTurn[] = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m): m is ChatTurn => !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }))
    .slice(-16);
  if (!messages.length || messages[messages.length - 1].role !== "user") return Response.json({ error: "Expected a conversation ending with a user message." }, { status: 400 });
  const a = body.attachment;
  const attachment = a?.data && a.mimeType && /^(image\/(png|jpe?g|webp|heic)|application\/pdf)$/.test(a.mimeType) && a.data.length <= MAX_ATTACHMENT
    ? { mimeType: a.mimeType, data: a.data, name: typeof a.name === "string" ? a.name.slice(0, 80) : undefined }
    : undefined;
  if (a?.data && !attachment) return Response.json({ error: "Attach a PNG, JPG, WEBP or PDF under 5 MB." }, { status: 400 });

  const profile = await currentProfile();
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const enc = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    async start(controller) {
      const emit = (e: AgentEvent) => {
        try {
          controller.enqueue(enc.encode(`${JSON.stringify(e)}\n`));
        } catch {}
      };
      try {
        await runAgent({
          ctx: { session, profile, lang: profile.language ?? "en", now: new Date(), origin: origin(req), opportunities: [...opportunities], attachment, by: "chat", emit },
          messages,
        });
      } catch (e) {
        emit({ type: "error", message: friendlyError(e) });
      }
      controller.close();
    },
  });
  return new Response(stream, { headers: { "content-type": "application/x-ndjson; charset=utf-8", "cache-control": "no-store", "x-accel-buffering": "no" } });
}
