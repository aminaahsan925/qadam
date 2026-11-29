import { NextResponse } from "next/server";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { matchOpportunity } from "@/lib/matcher";
import { buildPack, templateStatement } from "@/lib/drafter";
import { getProfile } from "@/lib/store";
import { claudeStatement } from "@/lib/claude";
import { packToPdf, packToDocx } from "@/lib/documents";

export const dynamic = "force-dynamic";

async function buildFor(id: string) {
  const opp = OPPORTUNITIES.find((o) => o.id === id);
  if (!opp) return null;
  const profile = await getProfile();
  const today = new Date();
  const match = matchOpportunity(profile, opp, today);
  let statement: string | undefined;
  let aiError: string | null = null;
  if (match.eligible) {
    try {
      const prompt = `Rewrite this application statement in the first person, keeping every fact exactly as given. Do not add achievements, numbers or claims. Keep it under 300 words and natural. Prompt: ${opp.essayPrompt}\n\nDraft:\n${templateStatement(profile, opp)}`;
      statement = (await claudeStatement(prompt)) ?? undefined;
    } catch (e) {
      aiError = (e as Error).message;
    }
  }
  return { opp, profile, match, pack: buildPack(profile, opp, today, statement), aiError };
}

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const format = new URL(req.url).searchParams.get("format");
  const built = await buildFor(id);
  if (!built) return NextResponse.json({ error: "Unknown opportunity" }, { status: 404 });
  if (!built.match.eligible) {
    return NextResponse.json({ error: "Not eligible", blockers: built.match.blockers }, { status: 422 });
  }

  if (format === "pdf") {
    const bytes = await packToPdf(built.pack);
    return new NextResponse(Buffer.from(bytes), {
      headers: { "content-type": "application/pdf", "content-disposition": `attachment; filename="${id}-application.pdf"` },
    });
  }
  if (format === "docx") {
    const buf = await packToDocx(built.pack);
    return new NextResponse(new Uint8Array(buf), {
      headers: {
        "content-type": "application/vnd.openxmlformats-officedocument.wordprocessingml.document",
        "content-disposition": `attachment; filename="${id}-application.docx"`,
      },
    });
  }
  return NextResponse.json({ match: built.match, pack: built.pack, aiError: built.aiError });
}
