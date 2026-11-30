import { geminiKey, geminiGenerate } from "./gemini.ts";
import { kvGet, kvSet } from "./kv.ts";
import type { Profile, Opportunity } from "./types.ts";

export interface InterviewQuestion { prompt: string; focus: string }
export interface InterviewScore {
  overall: number;
  specificity: number;
  structure: number;
  length: number;
  feedback: string;
}

/**
 * Generates 6 likely interview questions tailored to the opportunity's
 * programme type and the student's profile. If GEMINI_API_KEY is set, Gemini
 * writes them; otherwise falls back to the canonical set.
 */
export async function generateQuestions(opp: Opportunity, _profile: Profile): Promise<InterviewQuestion[]> {
  const fallback: InterviewQuestion[] = [
    { prompt: `Why do you want ${opp.title} and why now?`, focus: "motivation" },
    { prompt: `Describe a specific time you showed leadership in your community.`, focus: "leadership · STAR" },
    { prompt: `Tell me about a failure. What did you take from it?`, focus: "humility · growth" },
    { prompt: `Why ${opp.org.split(",")[0]} and not another similar programme?`, focus: "fit" },
    { prompt: `Where will you be in five years, and how does ${opp.title} change that?`, focus: "vision" },
    { prompt: `What question should I have asked you that I didn't?`, focus: "voice" },
  ];
  if (!geminiKey()) return fallback;
  const cacheKey = `questions:${opp.id}`;
  const cached = await kvGet<InterviewQuestion[]>(cacheKey);
  if (cached?.length) return cached;
  try {
    const prompt = `You are coaching a ${opp.type} interview for "${opp.title}" at ${opp.org}. Write six short questions the selection panel is most likely to ask a Pakistani applicant. Return JSON: {"questions":[{"prompt":"...","focus":"one or two words"}]}`;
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
 * Scores an interview answer. Deterministic numbers (specificity +
 * structure + length) ensure the UI always shows real feedback; Gemini
 * adds a sharp qualitative sentence when available.
 */
export async function scoreAnswer(question: InterviewQuestion, answer: string): Promise<InterviewScore> {
  const wordCount = answer.trim().split(/\s+/).filter(Boolean).length;
  const specifics = (answer.match(/\d+\s*(year|month|week|day|hour|%|students?|users?|people|rupees?|pkr|usd|points?)/gi) || []).length;
  // Capitalised words that do not start a sentence: names of people, places, projects.
  const names = (answer.match(/(?<![.!?]\s|^)\b[A-Z][a-z]{2,}(?:\s+[A-Z][a-z]+)*/g) || []).length;

  const specificity = Math.min(100, (specifics * 20) + (names * 10));
  const length = wordCount >= 70 && wordCount <= 130 ? 100 : wordCount < 40 ? 40 : wordCount > 200 ? 55 : 80;
  const structure = /(situation|task|action|result|context|then|finally|outcome)/i.test(answer) ? 85 : 55;

  const overall = Math.round((specificity * 0.4) + (structure * 0.3) + (length * 0.3));
  let feedback = structuralFeedback(wordCount, specifics, names);

  if (geminiKey() && answer.trim().length > 10) {
    try {
      const prompt = `You are a scholarship interview coach. The question was: "${question.prompt}" (focus: ${question.focus}). The candidate's answer:\n\n${answer}\n\nIn 2–3 sentences, give the single sharpest improvement. Be specific, kind, direct. No praise sandwich, no bullet lists.`;
      const { text } = await geminiGenerate({ prompt, temperature: 0.4, maxOutputTokens: 300 });
      if (text) feedback = text;
    } catch {}
  }
  return { overall, specificity, structure, length, feedback };
}

function structuralFeedback(words: number, specifics: number, names: number): string {
  const parts: string[] = [];
  if (words < 50) parts.push(`At ${words} words you're about half the length a panel expects. Add one concrete example.`);
  else if (words > 200) parts.push(`${words} words is too long for a spoken answer. Cut to one story.`);
  if (specifics === 0) parts.push(`No numbers or dates. Interviewers hire specificity: say "400 records a month", not "a lot".`);
  if (names === 0) parts.push(`Name one real person, project or place. It's what the panel remembers.`);
  return parts.join(" ") || `Clear, specific answer — good structure.`;
}
