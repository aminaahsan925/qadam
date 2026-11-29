import { NextResponse } from "next/server";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { matchOpportunity } from "@/lib/matcher";
import { buildPack, templateStatement } from "@/lib/drafter";
import { getProfile } from "@/lib/store";
import { claudeStatement } from "@/lib/claude";
import { geminiStatement } from "@/lib/gemini";
import { packToPdf, packToDocx } from "@/lib/documents";
import { currentUser } from "@/lib/auth";
import { allOpportunities } from "@/lib/discovery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

async function buildFor(id: string) {
  const user = await currentUser();
  const profile = user?.profile ?? (await getProfile());
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const opp = opportunities.find((o) => o.id === id);
  if (!opp) return null;
  const today = new Date();
  const match = matchOpportunity(profile, opp, today);
  let statement: string | undefined;
  let aiError: string | null = null;
  let generatedBy: "template" | "claude" | "gemini" = "template";

  if (match.eligible) {
    const prompt = `Rewrite this application statement in the first person. Keep every fact exactly as given — do not add achievements, numbers, companies or claims. Keep it under 300 words. Open with the essay question. Write like a real student, not a marketing team. Prompt: ${opp.essayPrompt}\n\nDraft:\n${templateStatement(profile, opp)}`;
    try {
      const claude = await claudeStatement(prompt);
      if (claude) {
        statement = claude;
        generatedBy = "claude";
      }
    } catch (e) {
      aiError = `Claude: ${(e as Error).message}`;
    }
    if (!statement) {
      try {
        const gemini = await geminiStatement(prompt);
        if (gemini) {
          statement = gemini;
          generatedBy = "gemini";
        }
      } catch (e) {
        aiError = aiError ? `${aiError}; Gemini: ${(e as Error).message}` : `Gemini: ${(e as Error).message}`;
      }
    }
  }
  const pack = buildPack(profile, opp, today, statement);
  pack.generatedBy = generatedBy === "claude" || generatedBy === "gemini" ? "claude" : "template";
  return { opp, profile, match, pack, aiError, generatedBy };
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
  return NextResponse.json({ match: built.match, pack: built.pack, aiError: built.aiError, generatedBy: built.generatedBy });
}
