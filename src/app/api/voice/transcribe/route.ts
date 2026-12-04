import { NextResponse } from "next/server";
import { currentSession } from "@/lib/auth";
import { geminiKey, geminiGenerate, explainGeminiError } from "@/lib/gemini";
import { aiGuard } from "@/lib/ratelimit";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

/** Voice → text for the chat mic. Keeps the script the student spoke in. */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  if (!geminiKey()) return NextResponse.json({ error: "Voice input needs Gemini." }, { status: 503 });
  const blocked = await aiGuard(session.email, "transcribe", 30, 60_000);
  if (blocked) return blocked;
  const body = (await req.json().catch(() => null)) as { audio?: { data?: string } } | null;
  const data = body?.audio?.data;
  if (!data) return NextResponse.json({ error: "No audio." }, { status: 400 });
  if (data.length > 3_500_000) return NextResponse.json({ error: "Recording too long — keep it under 40 seconds." }, { status: 413 });
  try {
    const { text } = await geminiGenerate({
      parts: [
        { text: "Transcribe this voice message exactly. Keep the language and script the speaker used: Urdu in Urdu script, Punjabi in Shahmukhi, Roman Urdu if they mix English words heavily, English as English. Output only the transcript." },
        { audio: { format: "wav", data } },
      ],
      tier: "fast",
      temperature: 0,
      timeoutMs: 20_000,
    });
    return NextResponse.json({ text: text ?? "" });
  } catch (e) {
    log.error("voice.transcribe", e);
    return NextResponse.json({ error: explainGeminiError(e) }, { status: 502 });
  }
}
