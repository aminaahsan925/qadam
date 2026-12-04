import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import type { Level, Opportunity, OppType, Profile, MatchResult } from "./types.ts";
import { geminiKey, geminiJson, geminiGenerate, type Part } from "./gemini.ts";
import { itemToOpportunity, hostCountry, clip } from "./extractor.ts";
import { toPlainText, decodeEntities } from "./fetcher.ts";
import { matchOpportunity } from "./matcher.ts";
import { replyLanguageRule, detectLang, hasForeignScript, type Lang } from "./language.ts";
import { normalizeRegion } from "./regions.ts";
import { isPublicAddress, blockedHostname } from "./netguard.ts";
import { scamRisk, RISK_WARNING } from "./scam.ts";

/**
 * "Check a post": a student shares a screenshot, link or text of an
 * opportunity they saw on Instagram, LinkedIn, WhatsApp or Facebook.
 * Gemini reads it into a structured listing; eligibility is decided by the
 * same rules engine as every other listing; Gemini then explains the verdict
 * in the student's own language using only those facts.
 */

export interface PostInput {
  text?: string;
  url?: string;
  image?: { mimeType: string; data: string };
}

export interface PostVerdict {
  isOpportunity: boolean;
  reason?: string;
  opportunity?: Opportunity;
  match?: Pick<MatchResult, "eligible" | "confirmed" | "score" | "reasons" | "blockers" | "daysLeft" | "matchedSkills">;
  reply: string;
  language: Lang;
  via: "gemini" | "rules";
  /** The post's words (transcribed from a screenshot when needed), for the fact-checker. */
  postText?: string;
}

const TYPES: OppType[] = ["scholarship", "fellowship", "internship", "hackathon", "grant", "program", "job"];

const POST_SCHEMA = {
  type: "object",
  properties: {
    isOpportunity: { type: "boolean", description: "True only for a concrete scholarship, fellowship, internship, hackathon, competition, grant, exchange, summer school or job someone can apply to." },
    notOpportunityReason: { type: "string" },
    title: { type: "string" },
    org: { type: "string", description: "Organisation offering it (not the page that reposted it)." },
    type: { type: "string", enum: TYPES },
    deadline: { type: "string", description: "Application deadline as YYYY-MM-DD, or empty if not stated." },
    hostCountry: { type: "string", description: "Where it takes place, or 'Online'." },
    eligibleCountries: { type: "array", items: { type: "string" }, description: "Country names whose citizens may apply, ONLY if the post restricts nationality. Empty if open to all or not stated." },
    openToAll: { type: "boolean", description: "True ONLY if the post explicitly says any nationality / international applicants / all countries may apply. False if it doesn't say." },
    eligibleGenders: { type: "array", items: { type: "string", enum: ["female", "male"] }, description: "ONLY if the post says the programme is restricted to women (or men). Empty if it merely encourages them." },
    eligibleRegions: { type: "array", items: { type: "string", enum: ["Punjab", "Sindh", "Khyber Pakhtunkhwa", "Balochistan", "Islamabad", "Gilgit-Baltistan", "Azad Kashmir"] }, description: "Pakistani provinces/regions whose domicile holders may apply, ONLY if the post restricts by domicile or province. Empty otherwise." },
    levels: { type: "array", items: { type: "string", enum: ["bachelor", "master", "phd"] }, description: "Degree levels applicants must currently be studying or have completed. Empty if any." },
    fields: { type: "array", items: { type: "string" }, description: "Fields of study it is limited to, in English. Empty if any field." },
    minCgpa: { type: "number", description: "Minimum CGPA on a 4.0 scale, 0 if not stated." },
    needBased: { type: "boolean" },
    amount: { type: "string", description: "Funding in a few words, e.g. 'Fully funded + €800 stipend'." },
    documents: { type: "array", items: { type: "string" } },
    applyUrl: { type: "string" },
    questions: { type: "array", items: { type: "string" }, description: "Essay or application questions the post mentions." },
    summary: { type: "string", description: "One or two plain English sentences describing the opportunity." },
    redFlags: { type: "array", items: { type: "string" }, description: "Short English phrases for any sign this post is a scam or fake: asks for a fee or payment, JazzCash/Easypaisa/bank transfer, guaranteed selection, short links, WhatsApp-only contact, asks for CNIC/passport by message, an agent instead of the official site. Empty if none." },
    postText: { type: "string", description: "The post's own words transcribed verbatim (up to ~1200 characters), including any fees, phone numbers, emails or promises it mentions." },
  },
  required: ["isOpportunity", "title", "type"],
};

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return (h >>> 0).toString(36);
}

/**
 * Reject links that point at the server's own network (SSRF): private, loopback,
 * link-local, metadata, NAT64 and other non-public ranges, checked on the literal host
 * and on every address it resolves to. fetchPageText calls this again on each redirect.
 */
export async function assertPublicUrl(raw: string, resolve: typeof lookup = lookup): Promise<URL> {
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    throw new Error("That doesn't look like a link.");
  }
  const refuse = () => new Error("That link can't be opened.");
  if (!/^https?:$/.test(url.protocol) || (url.port && !["80", "443"].includes(url.port))) throw new Error("Only normal web links can be checked.");
  if (url.username || url.password) throw refuse();
  // The URL parser already turns 0x7f.1, 2130706433 and similar into dotted form.
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (blockedHostname(host)) throw refuse();
  if (isIP(host)) {
    if (!isPublicAddress(host)) throw refuse();
    return url;
  }
  let addrs: { address: string }[];
  try {
    addrs = await resolve(host, { all: true });
  } catch {
    throw new Error("That website couldn't be found.");
  }
  if (!addrs.length || addrs.some((a) => !isPublicAddress(a.address))) throw refuse();
  return url;
}

/** Fetch a public page's title, description and text (follows up to 3 checked redirects). */
export async function fetchPageText(raw: string, fetchImpl: typeof fetch = fetch, resolve: typeof lookup = lookup): Promise<string> {
  let url = await assertPublicUrl(raw, resolve);
  for (let hop = 0; hop < 4; hop++) {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const res = await fetchImpl(url, {
        redirect: "manual",
        signal: ctrl.signal,
        headers: { "user-agent": "Mozilla/5.0 (compatible; QadamBot/1.0)", accept: "text/html,application/xhtml+xml" },
      });
      if (res.status >= 300 && res.status < 400 && res.headers.get("location")) {
        url = await assertPublicUrl(new URL(res.headers.get("location")!, url).toString(), resolve);
        continue;
      }
      if (!res.ok) throw new Error(`The page answered with HTTP ${res.status}.`);
      const html = (await res.text()).slice(0, 1_500_000);
      const meta = (name: string) =>
        new RegExp(`<meta[^>]+(?:property|name)=["']${name}["'][^>]+content=["']([^"']*)["']`, "i").exec(html)?.[1] ??
        new RegExp(`<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${name}["']`, "i").exec(html)?.[1];
      const title = meta("og:title") ?? /<title[^>]*>([\s\S]*?)<\/title>/i.exec(html)?.[1] ?? "";
      const desc = meta("og:description") ?? meta("description") ?? "";
      const body = toPlainText(/<body[\s\S]*<\/body>/i.exec(html)?.[0] ?? html).slice(0, 8000);
      return [decodeEntities(title), decodeEntities(desc), body].filter(Boolean).join("\n\n");
    } catch (e) {
      if ((e as Error).name === "AbortError") throw new Error("The page took too long to open.");
      throw e;
    } finally {
      clearTimeout(timer);
    }
  }
  throw new Error("Too many redirects.");
}

const normCountry = (c: string) => {
  const t = c.trim();
  if (/^pakistan(i|is)?$/i.test(t)) return "Pakistan";
  return t;
};

function toOpportunity(d: Record<string, unknown>, sourceUrl: string | undefined, now: Date): Opportunity {
  const title = clip(String(d.title ?? "Shared opportunity"), 160);
  const deadline = /^\d{4}-\d{2}-\d{2}$/.test(String(d.deadline ?? "")) ? String(d.deadline) : null;
  const list = (v: unknown, max = 12) => (Array.isArray(v) ? v.map((x) => String(x).trim()).filter(Boolean).slice(0, max) : []);
  const type = TYPES.includes(d.type as OppType) ? (d.type as OppType) : "scholarship";
  const applyUrl = /^https?:\/\//.test(String(d.applyUrl ?? "")) ? String(d.applyUrl) : sourceUrl ?? "";
  const minCgpa = Number(d.minCgpa);
  return {
    id: `shared-${hash(`${title}|${d.org ?? ""}`.toLowerCase())}`,
    title,
    org: String(d.org ?? "").trim().slice(0, 100) || "Shared by a student",
    type,
    countries: list(d.eligibleCountries, 250).map(normCountry),
    openToAll: d.openToAll === true || undefined,
    levels: list(d.levels).filter((l): l is Level => ["bachelor", "master", "phd"].includes(l)),
    genders: (() => { const g = list(d.eligibleGenders).filter((x): x is "female" | "male" => x === "female" || x === "male"); return g.length ? g : undefined; })(),
    regions: [...new Set(list(d.eligibleRegions).map(normalizeRegion).filter((r): r is NonNullable<typeof r> => Boolean(r)))],
    fields: list(d.fields),
    minCgpa: Number.isFinite(minCgpa) && minCgpa > 0 && minCgpa <= 4 ? minCgpa : undefined,
    needBased: d.needBased === true || undefined,
    skills: [],
    deadline,
    amount: String(d.amount ?? "").trim().slice(0, 80) || "See post",
    summary: clip(String(d.summary ?? title), 400),
    essayPrompt: list(d.questions, 1)[0] ?? `Why do you want to join ${title.slice(0, 80)}, and how will it move your goals forward?`,
    documents: list(d.documents).length ? list(d.documents) : ["CV", "Statement of purpose"],
    applyUrl,
    verified: "shared",
    hostCountry: String(d.hostCountry ?? "").trim() || hostCountry(title),
    source: "Shared by a student",
    publishedAt: now.toISOString(),
    questions: list(d.questions, 6),
  };
}

/** A risky post's reply opens with the warning, in the student's language. */
function withWarning(reply: string, o: Opportunity, lang: Lang): string {
  const level = o.risk?.level;
  return level === "high" || level === "medium" ? `${RISK_WARNING[lang][level]} ${reply}` : reply;
}

function slimMatch(m: MatchResult): PostVerdict["match"] {
  return { eligible: m.eligible, confirmed: m.confirmed, score: m.score, reasons: m.reasons, blockers: m.blockers, daysLeft: m.daysLeft, matchedSkills: m.matchedSkills };
}

/** Eligible on everything the post states, but it never says who may apply. */
const UNCONFIRMED: Record<Lang, (o: Opportunity) => string> = {
  en: (o) => `${o.title} may fit you, but the post doesn't say who can apply. Check the eligibility section on the official page before you prepare anything.`,
  roman: (o) => `${o.title} aap ke liye ho sakta hai, lekin post mein yeh nahi likha ke kaun apply kar sakta hai. Kuch tayyar karne se pehle official page par eligibility zaroor check karein.`,
  ur: (o) => `${o.title} آپ کے لیے ہو سکتا ہے، مگر پوسٹ میں یہ نہیں لکھا کہ کون اپلائی کر سکتا ہے۔ تیاری سے پہلے آفیشل پیج پر اہلیت ضرور دیکھیں۔`,
  pa: (o) => `${o.title} تہاڈے لئی ہو سکدا اے، پر پوسٹ وچ ایہ نئیں لکھیا کہ کون اپلائی کر سکدا اے۔ تیاری توں پہلاں آفیشل پیج تے اہلیت ضرور ویکھو۔`,
};

const FALLBACK: Record<Lang, (o: Opportunity, m: MatchResult) => string> = {
  en: (o, m) =>
    m.eligible && !m.confirmed
      ? UNCONFIRMED.en(o)
      : m.eligible
      ? `You meet the requirements for ${o.title} (fit ${m.score}/100). ${m.daysLeft !== null ? `Deadline in ${m.daysLeft} days. ` : ""}I'm now checking it's genuine; don't pay anyone or send documents until it's verified.`
      : `Not yet for ${o.title}: ${m.blockers.join("; ")}. I'll keep looking for ones that fit you.`,
  roman: (o, m) =>
    m.eligible && !m.confirmed
      ? UNCONFIRMED.roman(o)
      : m.eligible
      ? `Haan, aap ${o.title} ke liye apply kar sakte hain (fit ${m.score}/100). ${m.daysLeft !== null ? `Deadline mein ${m.daysLeft} din baqi hain. ` : ""}Yeh cheezein chahiye: ${o.documents.join(", ")}. “Prepare me” dabayein, main har qadam plan kar deta hoon.`
      : `Abhi ${o.title} aap ke liye nahi: ${m.blockers.join("; ")}. Main aap ke liye aur dhoondta hoon.`,
  ur: (o, m) =>
    m.eligible && !m.confirmed
      ? UNCONFIRMED.ur(o)
      : m.eligible
      ? `جی ہاں، آپ ${o.title} کے لیے اپلائی کر سکتے ہیں (فٹ ${m.score}/100)۔ ${m.daysLeft !== null ? `ڈیڈ لائن میں ${m.daysLeft} دن باقی ہیں۔ ` : ""}یہ چیزیں چاہییں: ${o.documents.join("، ")}۔`
      : `ابھی ${o.title} آپ کے لیے نہیں: ${m.blockers.join("؛ ")}۔`,
  pa: (o, m) =>
    m.eligible && !m.confirmed
      ? UNCONFIRMED.pa(o)
      : m.eligible
      ? `ہاں جی، تسیں ${o.title} لئی اپلائی کر سکدے او (فٹ ${m.score}/100)۔ ${m.daysLeft !== null ? `ڈیڈلائن وچ ${m.daysLeft} دن رہ گئے نیں۔ ` : ""}ایہ چیزاں چاہیدیاں نیں: ${o.documents.join("، ")}۔`
      : `اجے ${o.title} تہاڈے لئی نئیں: ${m.blockers.join("؛ ")}۔`,
};

async function explain(o: Opportunity, m: MatchResult, profile: Profile, lang: Lang): Promise<string> {
  const facts = {
    title: o.title,
    org: o.org,
    eligible: m.eligible,
    whoCanApplyStated: m.confirmed,
    fitScore: m.score,
    whyItFits: m.reasons,
    blockers: m.blockers,
    deadline: o.deadline,
    daysLeft: m.daysLeft,
    funding: o.amount,
    documents: o.documents,
    studentFirstName: profile.name.split(" ")[0],
  };
  const ask = (tier: "fast" | "quality") => geminiGenerate({
    system: [
      "You are Qadam, a warm older-sibling counsellor for Pakistani students.",
      replyLanguageRule(lang),
      `Reply in ${lang === "en" ? "English" : lang === "roman" ? "Roman Urdu" : lang === "ur" ? "Urdu script" : "Punjabi (Shahmukhi)"}.`,
      "Using ONLY the facts given, write 2–4 short sentences, no markdown, no lists, no invented details.",
      "If eligible but whoCanApplyStated is false: say it may fit but the post does not say who can apply, and tell them to check eligibility on the official page before preparing. Do not say they can apply.",
      "If eligible: start with the verdict, then the deadline and days left if known, then what to send, then suggest tapping “Prepare me” for a full step-by-step plan.",
      "If not eligible: say so kindly with the exact reason, do not list documents, and encourage them that their feed already has opportunities that do fit.",
    ].join("\n"),
    prompt: JSON.stringify(facts),
    temperature: 0.5,
    maxOutputTokens: 300,
    tier,
    timeoutMs: 12_000,
  });
  let { text } = await ask("fast");
  if (text && hasForeignScript(text, lang)) text = (await ask("quality").catch(() => ({ text: null }))).text;
  return text && !hasForeignScript(text, lang) ? text : FALLBACK[lang](o, m);
}

export async function analyzePost(input: PostInput, profile: Profile, opts: { now?: Date; fetchImpl?: typeof fetch } = {}): Promise<PostVerdict> {
  const now = opts.now ?? new Date();
  const lang: Lang = profile.language ?? (input.text ? detectLang(input.text) : "en");
  let text = input.text?.trim() ?? "";
  const url = input.url?.trim() || /https?:\/\/\S+/.exec(text)?.[0];
  if (url && text.replace(url, "").trim().length < 40 && !input.image) {
    text = `${text}\n\n${await fetchPageText(url, opts.fetchImpl)}`.trim();
  }

  const rulesVerdict = (): PostVerdict => {
    if (!text) throw new Error("Reading screenshots needs Gemini. Paste the post's text or link instead.");
    const [first, ...rest] = text.split("\n").filter(Boolean);
    const opp: Opportunity = { ...itemToOpportunity({ title: first.slice(0, 160), link: url ?? "", description: rest.join(" ").slice(0, 600), content: text, pubDate: "", categories: [], sourceId: "shared", sourceName: "Shared by a student" }), verified: "shared" as const, source: "Shared by a student" };
    opp.id = `shared-${hash(`${opp.title}|`.toLowerCase())}`;
    opp.risk = scamRisk(`${text}\n${url ?? ""}`);
    const m = matchOpportunity(profile, opp, now);
    return { isOpportunity: true, opportunity: opp, match: slimMatch(m), reply: withWarning(FALLBACK[lang](opp, m), opp, lang), language: lang, via: "rules", postText: text.slice(0, 3000) };
  };
  if (!geminiKey()) return rulesVerdict();

  const parts: Part[] = [{ text: `Today is ${now.toISOString().slice(0, 10)}. A Pakistani student shared this post from social media. Read it carefully (it may be in English, Urdu or mixed) and extract the opportunity. If the year of the deadline is missing, assume the next occurrence after today.` }];
  if (input.image) parts.push({ image: input.image });
  if (text) parts.push({ text: `Post text:\n${text.slice(0, 9000)}` });
  if (url) parts.push({ text: `Link: ${url}` });
  let data: Record<string, unknown>;
  try {
    ({ data } = await geminiJson<Record<string, unknown>>({ parts, schema: POST_SCHEMA, temperature: 0.1, maxOutputTokens: 900, tier: "fast", timeoutMs: 25_000, fetchImpl: opts.fetchImpl }));
  } catch (e) {
    // Gemini down or key blocked: pasted text and links still get a rules-based verdict.
    if (text) return rulesVerdict();
    throw e;
  }
  if (!data.isOpportunity) {
    const reason = String(data.notOpportunityReason ?? "").trim() || "This post doesn't describe something you can apply to.";
    // Keep the words: a post Gemini calls a scam still goes to the fact-checker.
    const postText = [String(data.title ?? "").slice(0, 160), String(data.postText ?? "").slice(0, 2000), text.slice(0, 2000)].filter(Boolean).join("\n");
    return { isOpportunity: false, reason, reply: reason, language: lang, via: "gemini", postText: postText || undefined };
  }
  const opp = toOpportunity(data, url, now);
  const redFlags = Array.isArray(data.redFlags) ? data.redFlags.map(String) : [];
  opp.risk = scamRisk(`${text}\n${url ?? ""}\n${opp.applyUrl}\n${opp.summary}`, redFlags);
  const m = matchOpportunity(profile, opp, now);
  let reply: string;
  try {
    reply = await explain(opp, m, profile, lang);
  } catch {
    reply = FALLBACK[lang](opp, m);
  }
  const postText = [String(data.postText ?? "").slice(0, 2000), input.text?.slice(0, 2000)].filter(Boolean).join("\n");
  return { isOpportunity: true, opportunity: opp, match: slimMatch(m), reply: withWarning(reply, opp, lang), language: lang, via: "gemini", postText };
}
