import { NextResponse } from "next/server";
import { friendlyError } from "@/lib/friendly";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { allOpportunities } from "@/lib/discovery";
import { currentSession } from "@/lib/auth";
import { currentProfile } from "@/lib/profile";
import { reviewDocument, type DocType } from "@/lib/review";
import { explainGeminiError, GeminiError } from "@/lib/gemini";
import { aiGuard } from "@/lib/ratelimit";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const TYPES: DocType[] = ["cv", "statement", "motivation", "cover", "other"];
const FILE = /^(application\/pdf|image\/(png|jpe?g|webp|heic|heif))$/;

export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in to review documents." }, { status: 401 });
  const blocked = await aiGuard(session.email, "review", 10, 60_000);
  if (blocked) return blocked;

  const body = (await req.json().catch(() => null)) as { docType?: string; oppId?: string; text?: string; file?: { mimeType?: string; data?: string } } | null;
  const docType = (TYPES.find((t) => t === body?.docType) ?? "other") as DocType;
  const text = String(body?.text ?? "").slice(0, 20_000).trim();
  const file = body?.file?.data ? body.file : undefined;
  if (!text && !file) return NextResponse.json({ error: "Upload the document or paste its text." }, { status: 400 });
  if (file && (!FILE.test(file.mimeType ?? "") || (file.data?.length ?? 0) > 4_000_000)) {
    return NextResponse.json({ error: "Upload a PDF or a photo under 3 MB." }, { status: 415 });
  }
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const opp = body?.oppId ? opportunities.find((o) => o.id === body.oppId) ?? null : null;
  try {
    const review = await reviewDocument({ file: file ? { mimeType: file.mimeType!, data: file.data! } : undefined, text, docType, opp, profile: await currentProfile() });
    return NextResponse.json(review);
  } catch (e) {
    if (e instanceof GeminiError) log.error("review.gemini", e);
    const msg = e instanceof GeminiError ? explainGeminiError(e) : friendlyError(e);
    return NextResponse.json({ error: msg }, { status: e instanceof GeminiError ? 502 : 400 });
  }
}
