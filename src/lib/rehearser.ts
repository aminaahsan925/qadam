import { geminiKey, geminiGenerate } from "./gemini.ts";
import { kvGet, kvSet } from "./kv.ts";
import type { Profile, Opportunity } from "./types.ts";

export interface InterviewQuestion { prompt: string; focus: string }
/**
 * Plain checks a student can act on, not a 0–100 grade: a regex can't judge an
 * interview answer, but it can tell whether there is a number, a name and a result.
 */
export interface InterviewScore {
  checks: { label: string; ok: boolean; tip: string }[];
  words: number;
  feedback: string;
}

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return (h >>> 0).toString(36);
}

/**
 * Six likely interview questions for this programme and this student: the panel will ask
 * about what is in their application, so the questions use their field, achievement and
 * goals. Gemini writes them when available; otherwise a set built from the same facts.
 */
export async function generateQuestions(opp: Opportunity, profile: Profile): Promise<InterviewQuestion[]> {
  const ach = profile.achievements.trim();
  const goal = profile.goals.trim();
  const fallback: InterviewQuestion[] = [
    { prompt: `Why do you want ${opp.title} and why now?`, focus: "motivation" },
    ach
      ? { prompt: `You mention: "${ach.slice(0, 140)}${ach.length > 140 ? "…" : ""}". What exactly did you do yourself, and what changed because of it?`, focus: "your evidence" }
      : { prompt: `Describe a specific time you showed leadership in your community.`, focus: "leadership · STAR" },
    { prompt: `Tell me about a failure. What did you take from it?`, focus: "humility · growth" },
    { prompt: `Why ${opp.org.split(",")[0]} and not another similar programme?`, focus: "fit" },
    goal
      ? { prompt: `You say your goal is: "${goal.slice(0, 120)}${goal.length > 120 ? "…" : ""}". What is the first concrete step after ${opp.title}?`, focus: "vision" }
      : { prompt: `Where will you be in five years, and how does ${opp.title} change that?`, focus: "vision" },
    { prompt: `How will what you learn in ${profile.field} help people back home in ${profile.city || "Pakistan"}?`, focus: "impact" },
  ];
  if (!geminiKey()) return fallback;
  const { cvText: _cv, name: _name, ...facts } = profile;
  const cacheKey = `questions2:${opp.id}:${hash(JSON.stringify(facts))}`;
  const cached = await kvGet<InterviewQuestion[]>(cacheKey);
  if (cached?.length) return cached;
  try {
    const prompt = [
      `You are coaching a ${opp.type} interview for "${opp.title}" at ${opp.org}. Write six short questions the selection panel is most likely to ask this Pakistani applicant.`,
      "At least three must probe what is in their profile below (their achievement, goals, field, skills), the way a panel reads an application before the interview. Never invent facts about them.",
      `Applicant: ${JSON.stringify(facts)}`,
      'Return JSON: {"questions":[{"prompt":"...","focus":"one or two words"}]}',
    ].join("\n");
    const { text } = await geminiGenerate({ prompt, json: true, temperature: 0.5, maxOutputTokens: 700 });
    const m = text?.match(/\{[\s\S]*\}/);
    if (!m) return fallback;
    const data = JSON.parse(m[0]) as { questions?: InterviewQuestion[] };
    const qs = (data.questions ?? []).filter((q) => typeof q?.prompt === "string" && q.prompt.trim()).map((q) => ({ prompt: q.prompt.trim(), focus: String(q.focus ?? "general").slice(0, 30) }));
    if (qs.length >= 4) {
      await kvSet(cacheKey, qs.slice(0, 6), 7 * 86_400);
      return qs.slice(0, 6);
    }
  } catch {}
  return fallback;
}

/**
 * Checks an answer for what panels listen for. Gemini, when available, adds the single
 * sharpest improvement; the checks always work offline.
 */
export async function scoreAnswer(question: InterviewQuestion, answer: string): Promise<InterviewScore> {
  const words = answer.trim().split(/\s+/).filter(Boolean).length;
  const hasNumber = /\d/.test(answer);
  // Capitalised words that do not start a sentence: names of people, places, projects.
  const hasName = /(?<![.!?]\s|^)\b[A-Z][a-z]{2,}/.test(answer) || /[\u0600-\u06FF]/.test(answer);
  const hasResult = /\b(result|so that|because of|which meant|led to|outcome|now|increased|reduced|saved|won|grew|learned|learnt)\b/i.test(answer);
  const checks = [
    { label: "A number or date", ok: hasNumber, tip: 'Say "400 records a month" or "in 2025", not "a lot" or "recently".' },
    { label: "A real name", ok: hasName, tip: "Name one person, project, place or organisation. It's what the panel remembers." },
    { label: "What changed", ok: hasResult, tip: "End with the result: what was different because of what you did." },
    { label: "About a minute", ok: words >= 60 && words <= 160, tip: words < 60 ? `${words} words is short for a spoken answer. Add one example.` : `${words} words is long. Keep one story.` },
  ];
  let feedback = checks.filter((c) => !c.ok).map((c) => c.tip)[0] ?? "Specific, named and with a result. Now say it out loud twice without notes.";
  if (geminiKey() && answer.trim().length > 10) {
    try {
      const prompt = `You are a scholarship interview coach. The question was: "${question.prompt}" (focus: ${question.focus}). The candidate's answer:

${answer}

In 2–3 sentences, give the single sharpest improvement. Be specific, kind, direct. Do not rewrite the answer for them. No praise sandwich, no bullet lists.`;
      const { text } = await geminiGenerate({ prompt, temperature: 0.4, maxOutputTokens: 300 });
      if (text) feedback = text;
    } catch {}
  }
  return { checks, words, feedback };
}
