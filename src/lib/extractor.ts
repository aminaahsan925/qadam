import type { Opportunity, Level, OppType } from "./types.ts";
import type { RssItem } from "./fetcher.ts";

const LEVEL_WORDS: [RegExp, Level][] = [
  [/\b(phd|doctoral|doctorate)\b/i, "master"],
  [/\b(master's?|msc|ma|mphil|graduate)\b/i, "bachelor"],
  [/\b(undergraduate|bachelor's?|bsc|ba|high school)\b/i, "bachelor"],
];
const TYPE_WORDS: [RegExp, OppType][] = [
  [/internship/i, "internship"],
  [/fellowship/i, "fellowship"],
  [/\bgrant\b|funding/i, "grant"],
  [/\bjob\b|vacancy|position/i, "job"],
  [/scholarship/i, "scholarship"],
];
const COUNTRY_WORDS = [
  "Pakistan", "India", "Bangladesh", "Nepal", "Sri Lanka",
  "Nigeria", "Kenya", "Ghana", "Uganda", "South Africa", "Ethiopia",
  "Indonesia", "Philippines", "Vietnam", "Malaysia", "Thailand",
  "USA", "UK", "Germany", "France", "Canada", "Australia", "Japan", "China", "Korea",
];
const SKILL_WORDS = ["research", "leadership", "community", "python", "javascript", "data", "writing", "engineering"];

function pick<T>(text: string, rules: [RegExp, T][]): T | undefined {
  for (const [re, val] of rules) if (re.test(text)) return val;
  return undefined;
}

function pickAll<T>(text: string, list: T[]): T[] {
  return list.filter((w) => new RegExp(`\\b${String(w)}\\b`, "i").test(text));
}

const DEADLINE_RE = /\b(deadline|apply by|closes?(?: on)?|last date)[^.\n:]{0,20}?[:\-]?\s*([A-Z][a-z]+ \d{1,2},? \d{4}|\d{1,2} [A-Z][a-z]+ \d{4}|\d{4}-\d{2}-\d{2})/i;

function parseDeadline(text: string): string | null {
  const m = DEADLINE_RE.exec(text);
  if (!m) return null;
  const d = new Date(m[2]);
  if (!Number.isFinite(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

/**
 * Turn an RSS item into a provisional Opportunity. Fields the item does not
 * state are left wide open, so the matcher does not block a student for
 * missing data; the UI marks the row as "discovered today — verify details".
 */
export function itemToOpportunity(item: RssItem): Opportunity {
  const text = `${item.title}\n${item.description}`;
  const type = pick(text, TYPE_WORDS) ?? "scholarship";
  const countries = pickAll(text, COUNTRY_WORDS);
  const skills = pickAll(text, SKILL_WORDS);
  const deadline = parseDeadline(text);
  return {
    id: `live-${item.sourceId}-${simpleHash(item.link || item.title)}`,
    title: item.title.slice(0, 160),
    org: item.sourceName,
    type,
    countries,
    levels: [],
    fields: [],
    skills,
    deadline,
    amount: type === "scholarship" ? "See listing" : "See listing",
    summary: item.description || item.title,
    essayPrompt: "Draft a statement of purpose that matches this listing's focus.",
    documents: ["CV", "Transcripts", "Statement"],
    applyUrl: item.link,
    verified: "curated",
  };
}

function simpleHash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return (h >>> 0).toString(36);
}
