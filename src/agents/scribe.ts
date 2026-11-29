import type { Agent } from "./types.ts";
import { templateStatement } from "../lib/drafter.ts";
import { geminiStatement } from "../lib/gemini.ts";
import { claudeStatement } from "../lib/claude.ts";

/**
 * SCRIBE — Writes the personal statement for each queued match. Prefers
 * Gemini 2.0 Flash when a key is live; Sonnet if Anthropic is configured;
 * the deterministic template otherwise, which never invents facts.
 */
export const scribe: Agent = {
  meta: { id: "scribe", name: "Scribe", role: "Drafts personal statements grounded on profile", model: "Gemini 2.0 Flash → Sonnet → template" },
  async run(ctx) {
    const hasGemini = Boolean(process.env.GEMINI_API_KEY);
    const hasClaude = Boolean(process.env.ANTHROPIC_API_KEY);
    for (const m of ctx.priority) {
      const base = templateStatement(ctx.profile, m.opportunity);
      const prompt = `Rewrite this application statement in the first person. Keep every fact exactly as given — do not add achievements, numbers, companies or claims. Open with the essay question. Keep it under 300 words. Prompt: ${m.opportunity.essayPrompt}\n\nDraft:\n${base}`;
      let text = base;
      let model: "gemini" | "claude" | "template" = "template";
      if (hasClaude) {
        try {
          const r = await claudeStatement(prompt);
          if (r) { text = r; model = "claude"; }
        } catch (e) {
          ctx.emit({ agent: "scribe", level: "warn", message: `${m.opportunity.title}: Claude ${(e as Error).message}` });
        }
      }
      if (model === "template" && hasGemini) {
        try {
          const r = await geminiStatement(prompt);
          if (r) { text = r; model = "gemini"; }
        } catch (e) {
          ctx.emit({ agent: "scribe", level: "warn", message: `${m.opportunity.title}: Gemini ${(e as Error).message}` });
        }
      }
      ctx.drafts.push({ id: m.opportunity.id, model, statement: text });
      ctx.emit({ agent: "scribe", level: "progress", message: `${m.opportunity.title} · ${model === "template" ? "template fallback" : `drafted by ${model}`} · ${text.split(/\s+/).length} words`, data: { id: m.opportunity.id, model } });
    }
    ctx.emit({
      agent: "scribe",
      level: "done",
      message: `${ctx.drafts.length} statement${ctx.drafts.length === 1 ? "" : "s"} written. Models used: ${summarise(ctx.drafts)}.`,
      data: { count: ctx.drafts.length },
    });
  },
};

function summarise(drafts: { model: string }[]) {
  const c: Record<string, number> = {};
  for (const d of drafts) c[d.model] = (c[d.model] ?? 0) + 1;
  return Object.entries(c).map(([k, v]) => `${v} × ${k}`).join(", ") || "—";
}
