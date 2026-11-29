import { NextResponse } from "next/server";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { allOpportunities } from "@/lib/discovery";
import { getProfile } from "@/lib/store";
import { currentUser } from "@/lib/auth";
import { generateQuestions, scoreAnswer } from "@/lib/rehearser";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const { action, oppId, questionIdx, answer } = body as { action: string; oppId: string; questionIdx?: number; answer?: string };
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const opp = opportunities.find((o) => o.id === oppId);
  if (!opp) return NextResponse.json({ error: "Unknown opportunity" }, { status: 404 });

  if (action === "start") {
    const user = await currentUser();
    const profile = user?.profile ?? (await getProfile());
    const questions = await generateQuestions(opp, profile);
    return NextResponse.json({ ok: true, questions, opportunity: { title: opp.title, org: opp.org } });
  }
  if (action === "score") {
    const questions = await generateQuestions(opp, await getProfile());
    const q = questions[questionIdx ?? 0];
    if (!q) return NextResponse.json({ error: "Question not found" }, { status: 400 });
    const score = await scoreAnswer(q, (answer || "").trim());
    return NextResponse.json({ ok: true, score });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
