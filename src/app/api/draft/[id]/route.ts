import { NextResponse } from "next/server";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { matchOpportunity } from "@/lib/matcher";
import { buildPack } from "@/lib/drafter";
import { currentProfile } from "@/lib/profile";
import { packToPdf, packToDocx } from "@/lib/documents";
import { currentSession } from "@/lib/auth";
import { allOpportunities } from "@/lib/discovery";
import { writeStatement } from "@/lib/writer";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in to open application packs." }, { status: 401 });
  const { id } = await params;
  const url = new URL(req.url);
  const format = url.searchParams.get("format");

  const profile = await currentProfile();
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const opp = opportunities.find((o) => o.id === id);
  if (!opp) return NextResponse.json({ error: "This opportunity is no longer in the feed." }, { status: 404 });

  const today = new Date();
  const match = matchOpportunity(profile, opp, today);
  if (!match.eligible) return NextResponse.json({ error: "Not eligible", blockers: match.blockers }, { status: 422 });

  // Same cache key for page, PDF and DOCX, so every format carries the identical statement.
  const fast = url.searchParams.get("fast") === "1" && !format;
  // fast=1: answer at once from the cache or the profile; the page then asks again for Gemini's plan.
  const written = await writeStatement(profile, opp, fast ? { cacheScope: session.email, cacheOnly: true } : { cacheScope: session.email, refresh: url.searchParams.get("refresh") === "1" && !format });
  const pack = buildPack(profile, opp, today, written.statement, written.model);
  const safe = id.replace(/[^a-z0-9-_]+/gi, "_");

  if (format === "pdf") {
    return new NextResponse(Buffer.from(await packToPdf(pack)), {
      headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${safe}-application.pdf"` },
    });
  }
  if (format === "docx") {
    return new NextResponse(new Uint8Array(await packToDocx(pack)), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "content-disposition": `attachment; filename="${safe}-application.docx"`,
      },
    });
  }
  return NextResponse.json({ match, pack, aiError: written.error ?? null, generatedBy: written.model, model: written.modelId ?? null, cached: Boolean(written.cached) });
}
