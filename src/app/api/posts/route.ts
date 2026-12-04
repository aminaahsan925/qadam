import { NextResponse } from "next/server";
import { friendlyError } from "@/lib/friendly";
import { currentSession } from "@/lib/auth";
import { currentProfile } from "@/lib/profile";
import { analyzePost } from "@/lib/posts";
import { addShared } from "@/lib/community";
import { explainGeminiError, GeminiError } from "@/lib/gemini";
import { aiGuard } from "@/lib/ratelimit";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const IMAGE = /^image\/(png|jpe?g|webp|heic|heif)$/;

export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in to check a post." }, { status: 401 });
  const blocked = await aiGuard(session.email, "posts", 12, 60_000);
  if (blocked) return blocked;

  const body = (await req.json().catch(() => null)) as { text?: string; url?: string; image?: { mimeType?: string; data?: string } } | null;
  const text = String(body?.text ?? "").slice(0, 10_000).trim();
  const url = String(body?.url ?? "").trim();
  const image = body?.image?.data ? body.image : undefined;
  if (!text && !url && !image) return NextResponse.json({ error: "Add a screenshot, a link, or the post's text." }, { status: 400 });
  if (image && (!IMAGE.test(image.mimeType ?? "") || (image.data?.length ?? 0) > 4_000_000)) {
    return NextResponse.json({ error: "Use a PNG or JPG screenshot under 3 MB." }, { status: 415 });
  }

  try {
    const verdict = await analyzePost({ text, url, image: image ? { mimeType: image.mimeType!, data: image.data! } : undefined }, await currentProfile());
    let shares = 0;
    let shareStatus: string | undefined;
    // A post that looks like a scam is never put in front of other students.
    if (verdict.isOpportunity && verdict.opportunity && verdict.opportunity.risk?.level !== "high") {
      const rec = await addShared(verdict.opportunity, session.email);
      shares = rec.shares;
      shareStatus = rec.status;
      verdict.opportunity = { ...verdict.opportunity, id: rec.opportunity.id, shares };
    }
    return NextResponse.json({ ...verdict, shares, shareStatus });
  } catch (e) {
    if (e instanceof GeminiError) log.error("posts.gemini", e);
    const msg = e instanceof GeminiError ? explainGeminiError(e) : friendlyError(e);
    return NextResponse.json({ error: msg }, { status: e instanceof GeminiError ? 502 : 400 });
  }
}
