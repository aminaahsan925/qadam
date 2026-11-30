import type { Opportunity, Profile } from "./types.ts";
import { templateStatement } from "./drafter.ts";
import { claudeStatement } from "./claude.ts";
import { geminiKey, geminiGenerate, explainGeminiError } from "./gemini.ts";
import { kvGet, kvSet } from "./kv.ts";

export type WriterModel = "claude" | "gemini" | "template";
export interface WrittenStatement {
  statement: string;
  model: WriterModel;
  modelId?: string;
  error?: string;
  cached?: boolean;
}

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return (h >>> 0).toString(36);
}

export function statementPrompt(profile: Profile, opp: Opportunity): string {
  return [
    "Rewrite this application statement in the first person, in the student's own plain voice.",
    "Keep every fact exactly as given. Do not add achievements, numbers, companies, titles or claims that are not in the draft.",
    "Open with the essay question, answer it in the first two sentences, and keep it under 300 words. No headings, no bullet points.",
    `Essay question: ${opp.essayPrompt}`,
    "",
    "Draft:",
    templateStatement(profile, opp),
  ].join("\n");
}

/**
 * Writes one personal statement: Claude if configured, then Gemini, then the
 * factual template. Results are cached per student + opportunity + profile
 * version, so the page, the PDF and the DOCX always show the same text.
 */
export async function writeStatement(
  profile: Profile,
  opp: Opportunity,
  opts: { cacheScope?: string; refresh?: boolean; timeoutMs?: number; cacheOnly?: boolean } = {},
): Promise<WrittenStatement> {
  const key = opts.cacheScope ? `draft:${hash(opts.cacheScope)}:${opp.id}:${hash(JSON.stringify(profile))}` : null;
  if (key && !opts.refresh) {
    const hit = await kvGet<WrittenStatement>(key);
    if (hit?.statement) return { ...hit, cached: true };
  }
  if (opts.cacheOnly) return { statement: templateStatement(profile, opp), model: "template" };

  const prompt = statementPrompt(profile, opp);
  const errors: string[] = [];
  let out: WrittenStatement | null = null;

  if (process.env.ANTHROPIC_API_KEY?.trim()) {
    try {
      const text = await claudeStatement(prompt, fetch, opts.timeoutMs);
      if (text) out = { statement: text, model: "claude" };
    } catch (e) {
      errors.push(`Claude: ${(e as Error).message}`);
    }
  }
  if (!out && geminiKey()) {
    try {
      const { text, model } = await geminiGenerate({ prompt, temperature: 0.4, maxOutputTokens: 900, timeoutMs: opts.timeoutMs });
      if (text) out = { statement: text, model: "gemini", modelId: model };
    } catch (e) {
      errors.push(explainGeminiError(e));
    }
  }
  if (!out) out = { statement: templateStatement(profile, opp), model: "template", ...(errors.length ? { error: errors.join(" ") } : {}) };

  // A fallback caused by a transient failure is cached briefly so it gets retried soon.
  if (key) await kvSet(key, out, out.error ? 600 : 7 * 86_400);
  return out;
}
