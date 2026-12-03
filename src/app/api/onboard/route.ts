import { NextResponse } from "next/server";
import { currentSession } from "@/lib/auth";
import { geminiKey, explainGeminiError } from "@/lib/gemini";
import { onboardTurn, profileFromCv, sanitizePatch, type Turn } from "@/lib/onboard";
import { aiGuard } from "@/lib/ratelimit";
import type { Lang } from "@/lib/language";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_AUDIO_B64 = 3_500_000; // ~40 s of 16 kHz mono WAV
const MAX_FILE_B64 = 4_000_000; // Vercel request bodies cap at 4.5 MB
const CV_TYPES = /^(application\/pdf|image\/(png|jpe?g|webp|heic|heif))$/;
const LANG = new Set(["en", "ur", "roman", "pa"]);

export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!geminiKey()) return NextResponse.json({ error: "Voice onboarding needs Gemini.", fallback: true }, { status: 503 });
  const blocked = await aiGuard(session.email, "onboard", 40, 5 * 60_000);
  if (blocked) return blocked;

  const body = (await req.json().catch(() => null)) as {
    history?: Turn[];
    profile?: unknown;
    language?: string;
    text?: string;
    audio?: { format?: string; data?: string };
    cv?: { mimeType?: string; data?: string };
  } | null;
  if (!body) return NextResponse.json({ error: "Bad request." }, { status: 400 });

  const language = (LANG.has(String(body.language)) ? body.language : "en") as Lang;
  const profile = sanitizePatch(body.profile);
  const history = (Array.isArray(body.history) ? body.history : [])
    .filter((t) => t && (t.role === "student" || t.role === "qadam") && typeof t.text === "string")
    .map((t) => ({ role: t.role, text: t.text.slice(0, 1500) }))
    .slice(-12);

  try {
    if (body.cv?.data) {
      if (!CV_TYPES.test(body.cv.mimeType ?? "")) return NextResponse.json({ error: "Upload your CV as a PDF or a photo." }, { status: 415 });
      if (body.cv.data.length > MAX_FILE_B64) return NextResponse.json({ error: "That file is too big — please keep it under 3 MB." }, { status: 413 });
      return NextResponse.json(await profileFromCv({ file: { mimeType: body.cv.mimeType!, data: body.cv.data }, profile, language }));
    }
    if (body.audio?.data) {
      if (body.audio.data.length > MAX_AUDIO_B64) return NextResponse.json({ error: "That recording is too long — try under 40 seconds." }, { status: 413 });
      const format = body.audio.format === "mp3" ? "mp3" : "wav";
      return NextResponse.json(await onboardTurn({ history, profile, language, audio: { format, data: body.audio.data } }));
    }
    const text = String(body.text ?? "").trim().slice(0, 2000);
    if (!text) return NextResponse.json({ error: "Say or type something first." }, { status: 400 });
    return NextResponse.json(await onboardTurn({ history, profile, language, text }));
  } catch (e) {
    log.error("onboard.gemini", e);
    return NextResponse.json({ error: explainGeminiError(e) }, { status: 502 });
  }
}
