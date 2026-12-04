import type { Opportunity, Profile } from "./types.ts";
import { statementOutline } from "./drafter.ts";
import { geminiKey, geminiGenerate, explainGeminiError } from "./gemini.ts";
import { kvGet, kvSet } from "./kv.ts";

export type WriterModel = "gemini" | "template";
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
    "You coach a Pakistani student to write their own application statement. Do NOT write the statement, or any sentence they could paste into it.",
    "Improve this plan: keep its numbered structure and every 'Your facts' line exactly as given, and make each 'Write:' line a specific prompt or question for this programme and this student.",
    "Never add achievements, numbers, companies, titles or claims that are not in the plan. Plain text, under 250 words.",
    `Programme: ${opp.title} (${opp.org}). ${opp.summary}`,
    "",
    "Plan:",
    statementOutline(profile, opp),
  ].join("\n");
}

/**
 * Writes one statement plan with Gemini, falling back to the factual
 * template plan. Results are cached per student + opportunity + profile
 * version, so the page, the PDF and the DOCX always show the same text.
 */
export async function writeStatement(
  profile: Profile,
  opp: Opportunity,
  opts: { cacheScope?: string; refresh?: boolean; timeoutMs?: number; cacheOnly?: boolean } = {},
): Promise<WrittenStatement> {
  const key = opts.cacheScope ? `plan:${hash(opts.cacheScope)}:${opp.id}:${hash(JSON.stringify(profile))}` : null;
  if (key && !opts.refresh) {
    const hit = await kvGet<WrittenStatement>(key);
    if (hit?.statement) return { ...hit, cached: true };
  }
  if (opts.cacheOnly) return { statement: statementOutline(profile, opp), model: "template" };

  const prompt = statementPrompt(profile, opp);
  const errors: string[] = [];
  let out: WrittenStatement | null = null;

  if (geminiKey()) {
    try {
      const { text, model } = await geminiGenerate({ prompt, temperature: 0.4, maxOutputTokens: 900, timeoutMs: opts.timeoutMs });
      if (text) out = { statement: text, model: "gemini", modelId: model };
    } catch (e) {
      errors.push(explainGeminiError(e));
    }
  }
  if (!out) out = { statement: statementOutline(profile, opp), model: "template", ...(errors.length ? { error: errors.join(" ") } : {}) };

  // A fallback caused by a transient failure is cached briefly so it gets retried soon.
  if (key) await kvSet(key, out, out.error ? 600 : 7 * 86_400);
  return out;
}
