import type { Opportunity } from "./types.ts";
import { OPPORTUNITIES } from "./opportunities.ts";
import { titleTokens, sameStory } from "./extractor.ts";
import { fetchPageText } from "./posts.ts";
import { geminiKey, geminiSearch, geminiJson } from "./gemini.ts";
import { LANG_NAME, type Lang } from "./language.ts";
import { parseFeed } from "./fetcher.ts";

/**
 * Free fallback when Gemini's Google Search grounding is unavailable (it has no
 * free quota on some keys): Google News search, the same public feed the Scout reads.
 * Returns coverage of the programme and any scam warnings that name it.
 */
export async function newsSearch(title: string, opts: { fetchImpl?: typeof fetch; timeoutMs?: number } = {}): Promise<{ query: string; articles: { title: string; url: string }[]; warnings: { title: string; url: string }[] }> {
  const words = [...titleTokens(title)].filter((w) => w.length > 2 && !/^(20\d\d|scholarship|scholarships|program|programme|apply|now|fully|funded|for|the|and)$/.test(w)).slice(0, 6);
  if (!words.length || (words.length === 1 && words[0].length < 5)) throw new Error("Not enough to search for");
  const query = words.join(" ");
  const fetchImpl = opts.fetchImpl ?? fetch;
  const get = async (q: string) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), opts.timeoutMs ?? 8_000);
    try {
      const res = await fetchImpl(`https://news.google.com/rss/search?q=${encodeURIComponent(q)}&hl=en-PK&gl=PK&ceid=PK:en`, { signal: ctrl.signal, headers: { "user-agent": "Mozilla/5.0 (compatible; QadamBot/1.0)" } });
      if (!res.ok) throw new Error(`Google News HTTP ${res.status}`);
      return parseFeed(await res.text(), { id: "verify", name: "Google News" }, 15);
    } finally {
      clearTimeout(timer);
    }
  };
  const [coverage, scams] = await Promise.all([get(query), get(`${query} scam OR fraud OR fake`).catch(() => [])]);
  const about = (t: string) => words.filter((w) => t.toLowerCase().includes(w)).length >= Math.max(Math.min(2, words.length), Math.ceil(words.length * 0.8));
  const articles = coverage.filter((i) => about(i.title)).slice(0, 6).map((i) => ({ title: i.title, url: i.link }));
  const warnings = scams.filter((i) => about(i.title) && /scam|fraud|fake|beware|warn|dhok/i.test(i.title)).slice(0, 4).map((i) => ({ title: i.title, url: i.link }));
  return { query, articles, warnings };
}

/**
 * The fact-checker. Fake scholarships that ask for a "processing fee" are a real
 * problem for Pakistani students, so before Qadam tells a student to apply it
 * investigates the post the way a careful counsellor would:
 *
 *   1. reads the post for scam patterns (fees, guarantees, WhatsApp-only contact…)
 *   2. compares it with programmes Qadam already knows are real
 *   3. checks where the link really goes
 *   4. opens that page and reads it
 *   5. searches Google for the official programme (Gemini + Search grounding)
 *   6. weighs all the evidence into a verdict, with every reason shown
 *
 * Each step reports progress, so the student watches the investigation happen.
 */

export type TrustVerdict = "verified" | "likely_real" | "unverified" | "suspicious" | "fake";
export interface TrustSignal { kind: "good" | "bad" | "info"; text: string }
export interface TrustStep { id: string; label: string; status: "done" | "skipped" | "failed"; detail?: string }
export interface TrustCheck {
  verdict: TrustVerdict;
  score: number;
  summary: string;
  signals: TrustSignal[];
  steps: TrustStep[];
  officialUrl?: string;
  officialDeadline?: string;
  sources: { title: string; url: string }[];
  closed: boolean;
  via: "gemini" | "rules";
}

const TRUSTED_SUFFIX = /\.(gov|gov\.pk|edu|edu\.pk|ac\.[a-z]{2}|edu\.[a-z]{2}|gov\.[a-z]{2}|go\.jp|int|europa\.eu)$/i;
const TRUSTED_HOSTS = [
  "daad.de", "chevening.org", "fulbright.org", "usefpakistan.org", "hec.gov.pk", "britishcouncil.org", "britishcouncil.pk", "cscuk.fcdo.gov.uk",
  "erasmus-plus.ec.europa.eu", "studyinjapan.go.jp", "mext.go.jp", "turkiyeburslari.gov.tr", "campuschina.org", "csc.edu.cn",
  "stipendiumhungaricum.hu", "akdn.org", "gatesfoundation.org", "rhodeshouse.ox.ac.uk", "summerofcode.withgoogle.com", "google.com",
  "withgoogle.com", "microsoft.com", "mlh.io", "devpost.com", "kaggle.com", "spaceappschallenge.org", "nasa.gov", "un.org", "unicef.org",
  "worldbank.org", "adb.org", "isdb.org", "ignite.org.pk", "pseb.org.pk", "nust.edu.pk", "lums.edu.pk", "studyinkorea.go.kr", "kgsp.or.kr",
  "australiaawards.gov.au", "mastercardfdn.org", "opensociety.org", "yseali.state.gov", "exchanges.state.gov", "commonwealth.int",
];
const AGGREGATORS = ["scholars4dev.com", "scholarshipscorner.website", "opportunitiescorners.com", "opportunitydesk.org", "youthop.com", "news.google.com", "opportunitiesforyouth.org", "afterschoolafrica.com"];
const SHORTENERS = ["bit.ly", "tinyurl.com", "t.ly", "cutt.ly", "rb.gy", "shorturl.at", "is.gd", "goo.gl", "ow.ly", "rebrand.ly", "s.id"];
const RISKY_HOSTS = ["blogspot.com", "wixsite.com", "weebly.com", "000webhostapp.com", "netlify.app", "carrd.co", "wa.me", "chat.whatsapp.com", "t.me", "linktr.ee"];

const host = (url: string) => {
  try {
    return new URL(url).hostname.replace(/^www\./, "").toLowerCase();
  } catch {
    return "";
  }
};
const onHost = (h: string, list: string[]) => list.some((d) => h === d || h.endsWith(`.${d}`));

/** Scam patterns in the post itself. Pure and fast; also the offline fallback. */
export function scanText(text: string): TrustSignal[] {
  const out: TrustSignal[] = [];
  const t = text.replace(/\s+/g, " ");
  const fee = /(processing|registration|application|admission|verification|security|service|form|visa processing)\s+(fee|charges?)|pay\s+(rs\.?|pkr|\$|usd|₨)\s*\d|jazz ?cash|easy ?paisa|bank transfer|send (the )?money|deposit\s+(rs|pkr|\$)/gi;
  for (const m of t.matchAll(fee)) {
    const before = t.slice(Math.max(0, m.index! - 14), m.index!).toLowerCase();
    if (/\bno\b|\bfree\b|\bwaiv|\bwithout\b|\bzero\b/.test(before) || /waiv|free/i.test(t.slice(m.index!, m.index! + m[0].length + 12))) continue;
    out.push({ kind: "bad", text: `Asks applicants to pay money (“${m[0].trim()}”). Real scholarships never charge a fee to win them.` });
    break;
  }
  if (/(100\s*%|guaranteed?)\s*(selection|admission|visa|scholarship|placement|job)|selection guaranteed|guaranteed (visa|admission)/i.test(t)) out.push({ kind: "bad", text: "Promises guaranteed selection or a guaranteed visa. No genuine programme can promise that." });
  if (/(only|last)\s+(today|\d+\s+seats?)|limited seats,? (apply|hurry)|hurry up|before it'?s too late/i.test(t)) out.push({ kind: "info", text: "Uses pressure language (“last seats”, “only today”). Slow down and check." });
  if (/\b(gmail|yahoo|hotmail|outlook)\.com\b/i.test(t) && !/@(?:[a-z0-9-]+\.)*(gov|edu|ac)\b/i.test(t)) out.push({ kind: "bad", text: "Uses a personal email address (Gmail/Yahoo) for applications instead of an official one." });
  if (/(whats\s?app|inbox|dm)\b[^.]{0,40}(\+?92|0)3\d{2}[-\s]?\d{7}|(\+?92|0)3\d{2}[-\s]?\d{7}[^.]{0,40}whats\s?app/i.test(t)) out.push({ kind: "bad", text: "Asks you to apply or pay through a personal WhatsApp number." });
  if (/\b(cnic|passport)\s*(copy|number|scan)\b[^.]{0,60}(whats\s?app|inbox|dm|gmail)|bank (account|details)|\bpassword\b|\botp\b/i.test(t)) out.push({ kind: "bad", text: "Asks for sensitive details (CNIC, bank account, OTP) outside an official website." });
  return out;
}

/** What the link says about the post. */
export function linkSignals(url: string | undefined): { signals: TrustSignal[]; trusted: boolean; aggregator: boolean } {
  const h = url ? host(url) : "";
  if (!h) return { signals: [{ kind: "info", text: "The post has no link to an official website." }], trusted: false, aggregator: false };
  if (onHost(h, SHORTENERS)) return { signals: [{ kind: "bad", text: `The link is hidden behind a URL shortener (${h}), so you can't see where it really goes.` }], trusted: false, aggregator: false };
  if (onHost(h, RISKY_HOSTS)) return { signals: [{ kind: "bad", text: `The link goes to ${h}, a free site anyone can make, not an official organisation.` }], trusted: false, aggregator: false };
  if (TRUSTED_SUFFIX.test(h) || onHost(h, TRUSTED_HOSTS)) return { signals: [{ kind: "good", text: `The link goes to an official domain (${h}).` }], trusted: true, aggregator: false };
  if (onHost(h, AGGREGATORS)) return { signals: [{ kind: "info", text: `${h} is a scholarship news site, not the official page. Apply only on the organisation's own website.` }], trusted: false, aggregator: true };
  return { signals: [{ kind: "info", text: `The link goes to ${h}. Make sure this is the organisation's own website.` }], trusted: false, aggregator: false };
}

/** A programme Qadam already knows is real (hand-checked listings). */
export function knownProgramme(opp: Pick<Opportunity, "title" | "org">, known: Opportunity[] = OPPORTUNITIES): Opportunity | null {
  const t = titleTokens(opp.title);
  return known.find((k) => k.verified === "curated" && (sameStory(titleTokens(k.title), t) || (k.org && opp.org && k.org.toLowerCase() === opp.org.toLowerCase() && sameStory(titleTokens(k.title), titleTokens(`${opp.title} ${opp.org}`))))) ?? null;
}

export function scoreSignals(signals: TrustSignal[], base = 50): number {
  let s = base;
  for (const x of signals) s += x.kind === "good" ? 15 : x.kind === "bad" ? -25 : 0;
  return Math.max(0, Math.min(100, s));
}

export function verdictFor(score: number, signals: TrustSignal[]): TrustVerdict {
  const bad = signals.filter((x) => x.kind === "bad").length;
  if (bad >= 2 && signals.some((x) => /pay money/.test(x.text))) return "fake";
  if (bad >= 1 && score < 50) return "suspicious";
  if (score >= 80) return "verified";
  if (score >= 62) return "likely_real";
  if (score < 35) return "suspicious";
  return "unverified";
}

const JUDGE_SCHEMA = {
  type: "object",
  properties: {
    exists: { type: "string", enum: ["confirmed", "not_found", "unclear"], description: "Do the search results / official page confirm this programme really exists?" },
    officialUrl: { type: "string", description: "The organisation's own page for the programme, if found." },
    officialDeadline: { type: "string", description: "Official deadline YYYY-MM-DD if found, else empty." },
    chargesFee: { type: "boolean", description: "True only if the official programme itself charges applicants a fee to apply or to receive the award." },
    contradictions: { type: "array", items: { type: "string" }, description: "Facts in the post that the official sources contradict (deadline, funding, eligibility, organiser)." },
    summary: { type: "string", description: "2-3 short sentences for the student, in the requested language, saying whether it looks real and what to do next." },
  },
  required: ["exists", "summary", "contradictions"],
};

const SUMMARY: Record<TrustVerdict, Record<Lang, string>> = {
  verified: { en: "This looks genuine. Still apply only through the official website.", roman: "Yeh asli lagta hai. Phir bhi sirf official website se apply karein.", ur: "یہ اصلی لگتا ہے۔ پھر بھی صرف آفیشل ویب سائٹ سے اپلائی کریں۔", pa: "ایہ اصلی لگدا اے۔ فیر وی صرف آفیشل ویب سائٹ توں اپلائی کرو۔" },
  likely_real: { en: "This probably is real, but confirm the details on the official website before applying.", roman: "Yeh shayad asli hai, lekin apply karne se pehle official website par details confirm karein.", ur: "یہ غالباً اصلی ہے، لیکن اپلائی کرنے سے پہلے آفیشل ویب سائٹ پر تفصیلات کی تصدیق کریں۔", pa: "ایہ شاید اصلی اے، پر اپلائی توں پہلاں آفیشل ویب سائٹ تے تفصیل پکی کرو۔" },
  unverified: { en: "I couldn't confirm this. Find the organisation's own website before you share any documents.", roman: "Main isay confirm nahi kar saka. Koi document dene se pehle organisation ki apni website dhoondein.", ur: "میں اس کی تصدیق نہیں کر سکا۔ کوئی دستاویز دینے سے پہلے ادارے کی اپنی ویب سائٹ تلاش کریں۔", pa: "میں ایہنوں پکا نئیں کر سکیا۔ کوئی کاغذ دین توں پہلاں ادارے دی اپنی ویب سائٹ لبھو۔" },
  suspicious: { en: "Be careful: this has warning signs. Don't pay anything or send documents until you've confirmed it on an official website.", roman: "Ehtiyat karein: is mein khatre ki nishaniyan hain. Official website par confirm kiye baghair na paise dein na documents bhejein.", ur: "احتیاط کریں: اس میں خطرے کی نشانیاں ہیں۔ آفیشل ویب سائٹ پر تصدیق کیے بغیر نہ پیسے دیں نہ دستاویزات بھیجیں۔", pa: "دھیان کرو: ایہدے وچ خطرے دیاں نشانیاں نیں۔ آفیشل ویب سائٹ تے پکا کیتے بغیر نہ پیسے دیو نہ کاغذ بھیجو۔" },
  fake: { en: "This looks like a scam. Do not pay or send your CNIC, passport or bank details.", roman: "Yeh fraud lagta hai. Na paise dein, na apna CNIC, passport ya bank details bhejein.", ur: "یہ فراڈ لگتا ہے۔ نہ پیسے دیں، نہ اپنا شناختی کارڈ، پاسپورٹ یا بینک تفصیلات بھیجیں۔", pa: "ایہ فراڈ لگدا اے۔ نہ پیسے دیو، نہ اپنا شناختی کارڈ، پاسپورٹ یا بینک دی تفصیل بھیجو۔" },
};

/** Use Gemini's wording only when it points the same way as the evidence score. */
function judgedAgrees(j: { exists: string; chargesFee?: boolean; summary: string } | null, v: TrustVerdict): boolean {
  if (!j?.summary?.trim()) return false;
  if (v === "verified" || v === "likely_real") return j.exists === "confirmed" && !j.chargesFee;
  if (v === "suspicious" || v === "fake") return j.exists !== "confirmed" || Boolean(j.chargesFee);
  return j.exists !== "confirmed";
}

export async function verifyOpportunity(input: {
  opp: Pick<Opportunity, "title" | "org" | "applyUrl" | "deadline" | "amount">;
  postText?: string;
  lang?: Lang;
  now?: Date;
  fetchImpl?: typeof fetch;
  /** DNS lookup for the link guard (tests pass a fake one). */
  resolve?: Parameters<typeof fetchPageText>[2];
  search?: boolean;
  onStep?: (step: TrustStep) => void;
}): Promise<TrustCheck> {
  const lang = input.lang ?? "en";
  const now = input.now ?? new Date();
  const steps: TrustStep[] = [];
  const step = (s: TrustStep) => {
    steps.push(s);
    input.onStep?.(s);
  };
  const signals: TrustSignal[] = [];
  const { opp } = input;

  // 1. The post itself.
  const scam = scanText(`${input.postText ?? ""}\n${opp.title}\n${opp.amount ?? ""}`);
  signals.push(...scam);
  step({ id: "scan", label: "Read the post for scam patterns", status: "done", detail: scam.length ? `${scam.filter((s) => s.kind === "bad").length} warning sign(s)` : "No scam patterns" });

  // 2. Programmes Qadam already knows.
  const known = knownProgramme(opp);
  if (known) {
    signals.push({ kind: "good", text: `Matches a programme Qadam has already verified: ${known.title} (${known.org}).` });
    if (known.deadline && opp.deadline && known.deadline !== opp.deadline) signals.push({ kind: "info", text: `The deadline in the post (${opp.deadline}) differs from the last known official one (${known.deadline}).` });
  }
  step({ id: "known", label: "Compared with programmes Qadam has verified", status: "done", detail: known ? `Match: ${known.title}` : "Not in Qadam's verified list" });

  // 3. The link.
  const link = linkSignals(opp.applyUrl || known?.applyUrl);
  signals.push(...link.signals);
  step({ id: "link", label: "Checked where the link goes", status: "done", detail: host(opp.applyUrl || known?.applyUrl || "") || "No link" });

  // 4. Open the page.
  let page = "";
  let deadLink = false;
  let pageMatches = false;
  const target = opp.applyUrl && !onHost(host(opp.applyUrl), [...SHORTENERS, "wa.me", "chat.whatsapp.com", "t.me"]) ? opp.applyUrl : known?.applyUrl;
  if (target) {
    try {
      page = (await fetchPageText(target, input.fetchImpl, input.resolve)).slice(0, 6000);
      const words = [...titleTokens(opp.title)].filter((w) => w.length > 3);
      const hits = words.filter((w) => page.toLowerCase().includes(w)).length;
      if (words.length && hits / words.length >= 0.5) {
        pageMatches = true;
        signals.push({ kind: "good", text: "The linked page really describes this programme." });
      }
      const pageFee = scanText(page).filter((s) => /pay money/.test(s.text));
      if (pageFee.length) signals.push({ kind: "bad", text: "The linked page itself asks applicants to pay." });
      step({ id: "page", label: "Opened the linked page", status: "done", detail: `${host(target)} · ${hits}/${words.length} key words found` });
    } catch (e) {
      const msg = (e as Error).message;
      deadLink = true;
      signals.push({ kind: "bad", text: /HTTP (404|410)/.test(msg) ? "The link is dead (page not found). Real programmes keep their pages up." : `The link doesn't open (${msg.replace(/\.$/, "")}).` });
      step({ id: "page", label: "Opened the linked page", status: "failed", detail: msg });
    }
  } else step({ id: "page", label: "Opened the linked page", status: "skipped", detail: "No safe link to open" });

  // 5 + 6. Search Google and weigh the evidence.
  let search: Awaited<ReturnType<typeof geminiSearch>> | null = null;
  let news: Awaited<ReturnType<typeof newsSearch>> | null = null;
  type Judged = { exists: string; officialUrl?: string; officialDeadline?: string; chargesFee?: boolean; contradictions: string[]; summary: string };
  let judged: Judged | null = null;
  if (geminiKey() && input.search !== false) {
    try {
      search = await geminiSearch(
        `Fact-check for a Pakistani student: is "${opp.title}"${opp.org ? ` by ${opp.org}` : ""} a real, genuine opportunity? Find its official website and its current official application deadline (today is ${now.toISOString().slice(0, 10)}). Does the official programme charge applicants any fee? Are there known scam warnings about it?`,
        { fetchImpl: input.fetchImpl },
      );
      step({ id: "search", label: "Searched Google for the official programme", status: "done", detail: search.sources.length ? `${search.sources.length} sources · ${search.sources.slice(0, 3).map((s) => s.title).join(", ")}` : "No sources" });
    } catch (e) {
      console.warn("[verify] Google Search grounding failed; using Google News:", (e as Error).message);
    }
  }
  if (!search && input.search !== false) {
    try {
      news = await newsSearch(opp.title, { fetchImpl: input.fetchImpl });
      // Real programmes get impersonated: for one already verified, a scam headline is advice, not a red flag.
      const trusted = signals.some((x) => x.kind === "good" && /already verified|official domain/.test(x.text));
      if (news.warnings.length) signals.push(trusted ? { kind: "info", text: `Scammers impersonate this programme (“${news.warnings[0].title}”). Apply only on the official site, and never pay anyone.` } : { kind: "bad", text: `News reports warn about scams using this name: “${news.warnings[0].title}”.` });
      else if (news.articles.length >= 2) signals.push({ kind: "info", text: `Google News has ${news.articles.length} reports about it.` });
      step({ id: "search", label: "Searched Google News for the programme", status: "done", detail: `${news.articles.length} report(s)${news.warnings.length ? ` · ${news.warnings.length} scam warning(s)` : " · no scam warnings"}` });
    } catch (e) {
      step({ id: "search", label: "Searched Google News for the programme", status: "failed", detail: (e as Error).message.slice(0, 100) });
    }
  }
  if (geminiKey()) {
    try {
      ({ data: judged } = await geminiJson<Judged>({
        system: `You are a careful fact-checker protecting students from fake scholarships. Judge only from the evidence given. Write "summary" in ${LANG_NAME[lang]}, warm and plain, 2-3 sentences, no markdown.`,
        prompt: JSON.stringify({
          post: { title: opp.title, org: opp.org, deadline: opp.deadline, funding: opp.amount, link: opp.applyUrl, text: input.postText?.slice(0, 2500) },
          warningSigns: signals.filter((s) => s.kind !== "good").map((s) => s.text),
          goodSigns: signals.filter((s) => s.kind === "good").map((s) => s.text),
          linkedPageExcerpt: page.slice(0, 2500),
          googleSearch: search ? { answer: search.text.slice(0, 3000), sources: search.sources.map((s) => s.title) } : "not available",
          googleNews: news ? { headlinesAboutIt: news.articles.map((a) => a.title), scamWarningHeadlines: news.warnings.map((a) => a.title) } : "not available",
        }),
        schema: JUDGE_SCHEMA,
        temperature: 0.1,
        maxOutputTokens: 700,
        tier: "fast",
        timeoutMs: 20_000,
        fetchImpl: input.fetchImpl,
      }));
      step({ id: "judge", label: "Weighed the evidence", status: "done" });
    } catch (e) {
      step({ id: "judge", label: "Weighed the evidence", status: "failed", detail: (e as Error).message.slice(0, 120) });
    }
  }

  if (judged) {
    if (judged.exists === "confirmed" && search) signals.push({ kind: "good", text: `Google Search confirms the programme exists${search.sources[0] ? ` (${search.sources.map((s) => s.title).slice(0, 2).join(", ")})` : ""}.` });
    if (judged.exists === "not_found" && search) signals.push({ kind: "bad", text: "Google Search found no official trace of this programme." });
    if (judged.chargesFee) signals.push({ kind: "bad", text: "The official sources say applicants must pay a fee." });
    for (const c of (judged.contradictions ?? []).slice(0, 3)) signals.push({ kind: "info", text: `Doesn't match official sources: ${c}` });
  }

  const officialDeadline = judged?.officialDeadline && /^\d{4}-\d{2}-\d{2}$/.test(judged.officialDeadline) ? judged.officialDeadline : known?.deadline ?? undefined;
  const deadline = officialDeadline ?? opp.deadline ?? null;
  const closed = Boolean(deadline && deadline < now.toISOString().slice(0, 10));
  if (closed) signals.push({ kind: "info", text: `The deadline (${deadline}) has already passed.` });

  // Hard gate: a positive verdict needs independent proof (a programme Qadam already verified,
  // Google confirming it, or an official-domain page that describes it) and no broken link or
  // warning sign. Without that, "couldn't confirm" is the honest answer, whatever the score says.
  const officialPage = pageMatches && link.trusted;
  const proven = Boolean(known) || (judged?.exists === "confirmed" && Boolean(search)) || officialPage;
  const hasBad = signals.some((x) => x.kind === "bad");
  let score = scoreSignals(signals);
  let verdict = verdictFor(score, signals);
  if ((verdict === "verified" || verdict === "likely_real") && (!proven || hasBad || deadLink)) {
    verdict = "unverified";
    score = Math.min(score, 45);
  }
  if (verdict === "verified" && !(known || officialPage)) verdict = "likely_real";
  if (deadLink && !known && verdict === "unverified") {
    verdict = "suspicious";
    score = Math.min(score, 30);
  }
  return {
    verdict,
    score,
    summary: judgedAgrees(judged, verdict) ? judged!.summary.trim() : SUMMARY[verdict][lang],
    signals,
    steps,
    officialUrl: judged?.officialUrl?.startsWith("http") ? judged.officialUrl : known?.applyUrl ?? (link.trusted ? opp.applyUrl : undefined),
    officialDeadline,
    sources: search?.sources ?? [...(news?.warnings ?? []), ...(news?.articles ?? [])].slice(0, 6),
    closed,
    via: judged ? "gemini" : "rules",
  };
}
