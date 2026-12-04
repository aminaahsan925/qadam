import { currentSession } from "@/lib/auth";
import { friendlyError } from "@/lib/friendly";
import { geminiSpeak } from "@/lib/gemini";
import { aiGuard } from "@/lib/ratelimit";
import { kvGet, kvSet } from "@/lib/kv";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return (h >>> 0).toString(36);
}

const g = globalThis as typeof globalThis & { __qadamTts?: Map<string, Uint8Array> };
const cache: Map<string, Uint8Array> = (g.__qadamTts ??= new Map());

/** Qadam's voice. Any failure returns 502 quickly so the browser's own voice takes over. */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return Response.json({ error: "Sign in first." }, { status: 401 });
  const blocked = await aiGuard(session.email, "tts", 30, 60_000);
  if (blocked) return blocked;
  const { text } = (await req.json().catch(() => ({}))) as { text?: string };
  const clean = String(text ?? "").replace(/[*_#>`]/g, "").replace(/\s+/g, " ").trim().slice(0, 600);
  if (!clean) return Response.json({ error: "Nothing to say." }, { status: 400 });

  const t0 = Date.now();
  let source = "memory";
  let wav = cache.get(clean);
  if (!wav) {
    // Repeated lines (greetings, common questions) are shared across students and instances.
    // "v2": the energetic voice; old warm clips in the store are not reused.
    const key = `tts:v2:${hash(clean)}:${clean.length}`;
    const stored = await kvGet<string>(key);
    if (stored) {
      wav = Uint8Array.from(Buffer.from(stored, "base64"));
      source = "store";
    } else {
      try {
        wav = await geminiSpeak(clean, { timeoutMs: 12_000 });
        source = "gemini";
      } catch (e) {
        log.error("tts.gemini", e);
        return Response.json({ error: friendlyError(e), fallback: true }, { status: 502 });
      }
      if (wav.length < 700_000) void kvSet(key, Buffer.from(wav).toString("base64"), 30 * 86_400);
    }
    cache.set(clean, wav);
    if (cache.size > 40) cache.delete(cache.keys().next().value!);
  }
  return new Response(new Uint8Array(wav), {
    headers: { "content-type": "audio/wav", "cache-control": "private, max-age=3600", "x-qadam-tts": `${source};${Date.now() - t0}ms` },
  });
}
