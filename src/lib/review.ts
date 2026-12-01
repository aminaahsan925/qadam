import type { Opportunity, Profile } from "./types.ts";
import { geminiKey, geminiJson, type Part } from "./gemini.ts";
import { replyLanguageRule, hasForeignScript, type Lang } from "./language.ts";

/**
 * Document review: a student uploads a CV, statement of purpose or motivation
 * letter; Qadam reviews it for one specific opportunity and returns exact
 * edits (quote → replacement), what's missing, and an improved version.
 * Explanations are in the student's language; the document stays in English.
 */

export type DocType = "cv" | "statement" | "motivation" | "cover" | "other";
export interface ReviewEdit { quote: string; suggestion: string; why: string; severity: "high" | "medium" | "low" }
export interface DocReview {
  docType: DocType;
  score: number;
  summary: string;
  strengths: string[];
  edits: ReviewEdit[];
  missing: string[];
  wordCount: number | null;
  wordLimit: number | null;
  improved: string;
  language: Lang;
  via: "gemini" | "rules";
}

const LANG_WORD: Record<Lang, string> = { en: "English", roman: "Roman Urdu", ur: "Urdu script", pa: "Punjabi (Shahmukhi)" };
const DOC_WORD: Record<DocType, string> = { cv: "CV / résumé", statement: "statement of purpose / personal statement", motivation: "motivation letter", cover: "cover letter", other: "application document" };

const REVIEW_SCHEMA = {
  type: "object",
  properties: {
    docType: { type: "string", enum: ["cv", "statement", "motivation", "cover", "other"] },
    score: { type: "integer", description: "0-100: how ready this document is to submit for THIS opportunity." },
    summary: { type: "string", description: "Two sentences, in the student's language: overall verdict and the single most important fix." },
    strengths: { type: "array", items: { type: "string" }, description: "2-3 genuine strengths, student's language." },
    edits: {
      type: "array",
      items: {
        type: "object",
        properties: {
          quote: { type: "string", description: "Exact text copied from the document that should change (max ~25 words)." },
          suggestion: { type: "string", description: "The replacement text, in English, ready to paste. Never invent facts: use a [placeholder] where the student must add a real number or name." },
          why: { type: "string", description: "One sentence in the student's language explaining why." },
          severity: { type: "string", enum: ["high", "medium", "low"] },
        },
        required: ["quote", "suggestion", "why", "severity"],
      },
    },
    missing: { type: "array", items: { type: "string" }, description: "Things this opportunity asks for that the document lacks (student's language)." },
    wordCount: { type: "integer" },
    wordLimit: { type: "integer", description: "The opportunity's word limit if known, else 0." },
    improved: { type: "string", description: "For statements/letters: the full improved version in English, keeping only the student's real facts and using [placeholders] for missing specifics. For CVs: the improved summary and top 4-6 bullet points." },
  },
  required: ["docType", "score", "summary", "strengths", "edits", "missing", "improved"],
};

const CLICHES: [RegExp, string][] = [
  [/\b(ever since i was (a )?(child|kid|young)|since childhood)\b/i, "Opening with childhood is a cliché panels see constantly. Start with a specific moment or result instead."],
  [/\b(passionate|hard[- ]?working|dedicated|highly motivated)\b/i, "Adjectives like this are claims. Replace with one concrete example that proves it."],
  [/\b(i want to (make|change) the world|make a difference)\b/i, "Too vague. Say exactly what you will change, for whom, and where."],
  [/\b(various|many things|a lot of|etc\.?)\b/i, "Vague. Name the specific things."],
];

/** Rules-only review for pasted text (no Gemini needed). */
export function rulesReview(text: string, docType: DocType, opp: Opportunity | null, lang: Lang): DocReview {
  const words = text.trim().split(/\s+/).filter(Boolean);
  const edits: ReviewEdit[] = [];
  for (const sentence of text.split(/(?<=[.!?])\s+/)) {
    for (const [re, why] of CLICHES) {
      if (re.test(sentence) && edits.length < 6) {
        edits.push({ quote: sentence.trim().slice(0, 180), suggestion: "[Rewrite this with one specific example: what you did, for whom, and a number]", why, severity: "medium" });
        break;
      }
    }
  }
  const numbers = (text.match(/\d+/g) ?? []).length;
  const missing: string[] = [];
  if (numbers === 0) missing.push("No numbers or results — add at least one measurable outcome (users, %, time saved, people helped).");
  if (opp && !new RegExp(opp.org.split(/\s+/)[0], "i").test(text) && docType !== "cv") missing.push(`It never mentions ${opp.org} — say why this programme specifically.`);
  if (docType !== "cv" && !/\b(will|plan|after|return|goal)\b/i.test(text)) missing.push("No clear plan for after the programme.");
  const score = Math.max(20, Math.min(85, 70 - edits.length * 6 + Math.min(numbers, 4) * 4 - missing.length * 8 + (words.length > 120 ? 6 : -10)));
  return {
    docType,
    score,
    summary: "Automatic check (AI review is offline): look at the flagged lines first, then add one measurable result.",
    strengths: words.length > 150 ? ["Enough material to work with."] : [],
    edits,
    missing,
    wordCount: words.length,
    wordLimit: null,
    improved: "",
    language: lang,
    via: "rules",
  };
}

export async function reviewDocument(input: {
  file?: { mimeType: string; data: string };
  text?: string;
  docType: DocType;
  opp: Opportunity | null;
  profile: Profile;
  fetchImpl?: typeof fetch;
}): Promise<DocReview> {
  const lang: Lang = input.profile.language ?? "en";
  const text = input.text?.trim() ?? "";
  if (!geminiKey()) {
    if (!text) throw new Error("Reviewing uploaded files needs Gemini. Paste the text instead.");
    return rulesReview(text, input.docType, input.opp, lang);
  }
  const { cvText: _cv, ...facts } = input.profile;
  const parts: Part[] = [
    {
      text: [
        `Review this ${DOC_WORD[input.docType]}.`,
        input.opp
          ? `It is for: ${input.opp.title} (${input.opp.org}, ${input.opp.type}). Essay prompt: ${input.opp.essayPrompt}. Required documents: ${input.opp.documents.join(", ")}. Programme summary: ${input.opp.summary}`
          : "No specific opportunity: review it for scholarship/internship applications in general.",
        `Student profile (facts you may rely on): ${JSON.stringify(facts)}`,
      ].join("\n"),
    },
  ];
  if (input.file) parts.push({ image: input.file });
  if (text) parts.push({ text: `Document text:\n${text.slice(0, 15_000)}` });

  const call = (tier: "fast" | "quality") =>
    geminiJson<Partial<DocReview> & { edits?: ReviewEdit[] }>({
      system: [
        "You are Qadam, an expert, kind application reviewer for Pakistani students — like an older sibling who has sat on selection panels. Be specific and honest; praise only what is genuinely good.",
        replyLanguageRule(lang),
        `Write summary, strengths, why and missing in ${LANG_WORD[lang]}. Write quote (copied exactly from the document) and suggestion and improved in English.`,
        "Give 4-8 edits, most important first. Prefer fixes that make claims specific and measurable, tie the student to THIS programme, cut clichés, and fix grammar that would hurt them.",
        "Never invent achievements, numbers, employers or awards. Where a fact is missing, write a [placeholder] like [number of users].",
        "If the document is clearly not a CV/statement/letter, say so in summary and give no edits.",
      ].join("\n"),
      parts,
      schema: REVIEW_SCHEMA,
      temperature: 0.3,
      maxOutputTokens: 3000,
      tier,
      timeoutMs: 45_000,
      hedgeMs: 12_000,
      fetchImpl: input.fetchImpl,
    });

  let { data } = await call("fast");
  const visible = [data.summary, ...(data.strengths ?? []), ...(data.missing ?? []), ...(data.edits ?? []).map((e) => e.why)].join(" ");
  if (hasForeignScript(visible, lang)) ({ data } = await call("quality").catch(() => ({ data })));

  const edits = (data.edits ?? [])
    .filter((e) => e?.quote && e.suggestion)
    .slice(0, 8)
    .map((e) => ({ quote: String(e.quote).slice(0, 400), suggestion: String(e.suggestion).slice(0, 800), why: String(e.why ?? "").slice(0, 300), severity: (["high", "medium", "low"].includes(e.severity) ? e.severity : "medium") as ReviewEdit["severity"] }));
  const wordCount = text ? text.split(/\s+/).filter(Boolean).length : Number.isFinite(data.wordCount) && (data.wordCount as number) > 0 ? (data.wordCount as number) : null;
  const wordLimit = Number.isFinite(data.wordLimit) && (data.wordLimit as number) > 0 ? (data.wordLimit as number) : null;
  return {
    docType: (["cv", "statement", "motivation", "cover", "other"] as DocType[]).find((t) => t === data.docType) ?? input.docType,
    score: Math.max(0, Math.min(100, Math.round(Number(data.score) || 0))),
    summary: String(data.summary ?? "").slice(0, 600),
    strengths: (data.strengths ?? []).map(String).slice(0, 4),
    edits,
    missing: (data.missing ?? []).map(String).slice(0, 6),
    wordCount,
    wordLimit,
    improved: String(data.improved ?? "").slice(0, 8000),
    language: lang,
    via: "gemini",
  };
}
