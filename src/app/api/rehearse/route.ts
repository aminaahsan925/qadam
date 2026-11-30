import { NextResponse } from "next/server";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { allOpportunities } from "@/lib/discovery";
import { currentProfile } from "@/lib/profile";
import { currentSession } from "@/lib/auth";
import { generateQuestions, scoreAnswer, type InterviewQuestion } from "@/lib/rehearser";
import { rateLimit, tooMany } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 45;

export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in to practise." }, { status: 401 });
  const limit = rateLimit(`rehearse:${session.email}`, 30, 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);

  const body = (await req.json().catch(() => ({}))) as { action?: string; oppId?: string; questionIdx?: number; question?: InterviewQuestion; answer?: string };
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const opp = opportunities.find((o) => o.id === body.oppId);
  if (!opp) return NextResponse.json({ error: "Unknown opportunity" }, { status: 404 });
  const profile = await currentProfile();

  if (body.action === "start") {
    const questions = await generateQuestions(opp, profile);
    return NextResponse.json({ ok: true, questions, opportunity: { title: opp.title, org: opp.org } });
  }
  if (body.action === "score") {
    const answer = String(body.answer ?? "").trim().slice(0, 4000);
    if (!answer) return NextResponse.json({ error: "Answer is empty." }, { status: 400 });
    // Score against the exact question the student saw, not a regenerated set.
    let q: InterviewQuestion | undefined =
      body.question && typeof body.question.prompt === "string" ? { prompt: body.question.prompt.slice(0, 400), focus: String(body.question.focus ?? "general").slice(0, 30) } : undefined;
    if (!q) q = (await generateQuestions(opp, profile))[body.questionIdx ?? 0];
    if (!q) return NextResponse.json({ error: "Question not found" }, { status: 400 });
    return NextResponse.json({ ok: true, score: await scoreAnswer(q, answer) });
  }
  return NextResponse.json({ error: "Unknown action" }, { status: 400 });
}
