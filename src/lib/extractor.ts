import type { Opportunity, Level, OppType } from "./types.ts";
import type { RssItem } from "./fetcher.ts";

/**
 * Turns a raw feed item into a structured Opportunity using deterministic
 * rules only, so every field can be traced back to the source text. Where
 * the listing is silent, the field stays open (empty = no restriction) and
 * the UI tells the student to verify on the official page.
 */

const MONTHS: Record<string, number> = {
  jan: 0, january: 0, feb: 1, february: 1, mar: 2, march: 2, apr: 3, april: 3, may: 4, jun: 5, june: 5,
  jul: 6, july: 6, aug: 7, august: 7, sep: 8, sept: 8, september: 8, oct: 9, october: 9, nov: 10, november: 10, dec: 11, december: 11,
};
const MONTH_RE = "(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sept?(?:ember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\\.?";
const DATE_PATTERNS: { re: RegExp; parts: (m: RegExpExecArray) => [number, number, number] }[] = [
  { re: new RegExp(`\\b${MONTH_RE}\\s+(\\d{1,2})(?:st|nd|rd|th)?,?\\s+(20\\d{2})\\b`, "i"), parts: (m) => [Number(m[3]), MONTHS[m[1].toLowerCase()], Number(m[2])] },
  { re: new RegExp(`\\b(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_RE},?\\s+(20\\d{2})\\b`, "i"), parts: (m) => [Number(m[3]), MONTHS[m[2].toLowerCase()], Number(m[1])] },
  { re: /\b(20\d{2})-(\d{2})-(\d{2})\b/, parts: (m) => [Number(m[1]), Number(m[2]) - 1, Number(m[3])] },
];
const DEADLINE_CUE = /\b(deadline|apply by|apply before|applications? (?:close|closes|closing|due)|closing date|last date(?: to apply)?|due date|submit (?:by|before))\b/gi;
const NO_DEADLINE = /^[\s:–-]*(unspecified|ongoing|rolling|open|varies|not specified|tba|tbc)/i;

function toIsoDate(y: number, mon: number, d: number): string | null {
  if (!(mon >= 0 && mon <= 11) || d < 1 || d > 31 || y < 2020 || y > 2035) return null;
  const dt = new Date(Date.UTC(y, mon, d));
  return dt.getUTCDate() === d ? dt.toISOString().slice(0, 10) : null;
}

function firstDate(text: string): string | null {
  let best: { at: number; iso: string } | null = null;
  for (const p of DATE_PATTERNS) {
    const m = p.re.exec(text);
    if (!m) continue;
    const iso = toIsoDate(...p.parts(m));
    if (iso && (!best || m.index < best.at)) best = { at: m.index, iso };
  }
  return best?.iso ?? null;
}

/** Finds the date that follows a deadline cue. Returns null for rolling or unstated deadlines. */
export function parseDeadline(text: string): string | null {
  DEADLINE_CUE.lastIndex = 0;
  let m: RegExpExecArray | null;
  while ((m = DEADLINE_CUE.exec(text)) !== null) {
    const window = text.slice(m.index + m[0].length, m.index + m[0].length + 90);
    if (NO_DEADLINE.test(window)) return null;
    const d = firstDate(window);
    if (d) return d;
  }
  return null;
}

const COUNTRIES = [
  "Pakistan", "United Kingdom", "UK", "United States", "USA", "Canada", "Australia", "New Zealand", "Germany", "France",
  "Netherlands", "Belgium", "Sweden", "Norway", "Denmark", "Finland", "Ireland", "Switzerland", "Austria", "Italy",
  "Spain", "Portugal", "Hungary", "Poland", "Czech Republic", "Turkey", "Türkiye", "China", "Japan", "South Korea",
  "Korea", "Taiwan", "Singapore", "Malaysia", "Thailand", "Indonesia", "Saudi Arabia", "UAE", "Qatar", "Brunei",
  "Russia", "Estonia", "Romania", "Greece", "Israel", "Egypt", "Morocco", "South Africa", "Kenya", "Rwanda", "Cuba",
  "Bangladesh", "India", "Sri Lanka", "Nepal", "Iran", "Kazakhstan", "Uzbekistan", "Azerbaijan", "Kyrgyzstan", "Oman", "Kuwait",
  "Bahrain", "Jordan", "Mexico", "Brazil", "Chile", "Scotland", "Nigeria", "Ghana", "Uganda", "Ethiopia", "Tanzania",
  "Zambia", "Zimbabwe", "Philippines", "Vietnam", "Ukraine",
];
/** Cities that place a listing in a country when the title names no country. */
const CITIES: Record<string, string> = {
  Delhi: "India", Mumbai: "India", Bengaluru: "India", Bangalore: "India", Hyderabad: "India", Chennai: "India",
  Lagos: "Nigeria", Abuja: "Nigeria", Nairobi: "Kenya", Accra: "Ghana", Kampala: "Uganda", Dhaka: "Bangladesh", Kathmandu: "Nepal",
  Colombo: "Sri Lanka", Kyiv: "Ukraine", Lviv: "Ukraine", Manila: "Philippines",
};
const COUNTRY_ALIASES: Record<string, string> = { UK: "United Kingdom", USA: "United States", Korea: "South Korea", Türkiye: "Turkey" };
const ADJECTIVES: Record<string, string> = {
  Chinese: "China", Japanese: "Japan", Korean: "South Korea", German: "Germany", French: "France", British: "United Kingdom",
  Turkish: "Turkey", Russian: "Russia", Saudi: "Saudi Arabia", Hungarian: "Hungary", Italian: "Italy", Australian: "Australia",
  Canadian: "Canada", American: "United States", Cuban: "Cuba", Swedish: "Sweden", Dutch: "Netherlands", Irish: "Ireland",
  Swiss: "Switzerland", Austrian: "Austria", Belgian: "Belgium", Malaysian: "Malaysia", Emirati: "UAE", Qatari: "Qatar",
};

/** Where the programme takes place, from the title. Not an eligibility rule. */
export function hostCountry(title: string): string | undefined {
  for (const c of COUNTRIES) {
    if (c === "Pakistan") continue;
    if (new RegExp(`\\b${c}\\b`).test(title)) return COUNTRY_ALIASES[c] ?? c;
  }
  for (const [adj, c] of Object.entries(ADJECTIVES)) if (new RegExp(`\\b${adj}\\b`).test(title)) return c;
  for (const [city, c] of Object.entries(CITIES)) if (new RegExp(`\\b${city}\\b`).test(title)) return c;
  if (/\bafrica\b/i.test(title)) return "Africa";
  if (/\bonline\b|\bvirtual\b|\bremote\b/i.test(title)) return "Online";
  return undefined;
}

/** Demonyms that reserve a listing for one country or region ("for Nigerian youth", "to Bangladeshi students"). */
const NATIONALITIES: Record<string, string> = {
  indian: "India", nigerian: "Nigeria", kenyan: "Kenya", ghanaian: "Ghana", african: "Africa", "southern african": "Africa",
  "south african": "South Africa", "east african": "Africa", "west african": "Africa", bangladeshi: "Bangladesh", nepali: "Nepal",
  nepalese: "Nepal", "sri lankan": "Sri Lanka", egyptian: "Egypt", filipino: "Philippines", indonesian: "Indonesia",
  vietnamese: "Vietnam", american: "United States", eu: "European Union", european: "European Union", british: "United Kingdom",
  canadian: "Canada", australian: "Australia", ugandan: "Uganda", zambian: "Zambia", zimbabwean: "Zimbabwe", ethiopian: "Ethiopia",
  rwandan: "Rwanda", tanzanian: "Tanzania", malaysian: "Malaysia", chinese: "China", ukrainian: "Ukraine", afghan: "Afghanistan",
  palestinian: "Palestine",
};
const DEMONYM = Object.keys(NATIONALITIES).sort((a, b) => b.length - a.length).join("|");
/** "for Nigerian youth", "to Bangladeshi students", "Ruth First Scholarship for Southern Africans". */
const RESERVED_FOR = new RegExp(`\\b(?:for|to)\\s+(?:young\\s+|aspiring\\s+|emerging\\s+|talented\\s+)?(${DEMONYM})s?\\b(?!\\s+(?:universit|institut|compan|government))`, "i");
const YOUNG_DEMONYMS = new RegExp(`\\b(?:young|aspiring)\\s+(${DEMONYM})s\\b|\\b(${DEMONYM})\\s+(?:students|researchers|scholars|leaders|youth|women|professionals|entrepreneurs|citizens|nationals|journalists|innovators)\\b`, "i");
/** "Grant for Startups and Developers in Nigeria", "Opportunities Across Africa". */
const LOCAL_ENTITIES = new RegExp(`\\b(?:startups?|developers?|entrepreneurs?|organi[sz]ations?|ngos?|youths?|women|residents|smes?|innovators?|opportunities)\\s+(?:in|across|from)\\s+(${[...COUNTRIES, "Africa"].join("|")})\\b`, "i");
const OPEN_TO_ALL = /\b(all nationalities|any nationality|open to (?:all|international|students from (?:all|any))|international (?:students|applicants|candidates)|students from (?:all|any) countr|citizens of (?:all|any) countr|all countries|applicants from around the world|global applicants)\b/i;
const PAKISTANI_APPLICANTS = /\b(pakistani (?:students|applicants|nationals|citizens|youth|graduates|women|candidates)|(?:students|applicants|citizens|nationals) (?:from|of) pakistan|pakistan(?:is)? (?:can|may|are eligible to) apply|open to pakistan|including pakistan)\b/i;

/**
 * Who may apply, as far as the text says. `countries` is set only when the listing is reserved
 * for named countries; `openToAll` only when it says any nationality may apply. Neither means
 * the listing is silent, and the matcher then asks the student to check the official page.
 */
export function eligibilityFromText(title: string, body: string, type: OppType): { countries: string[]; openToAll?: boolean; pakistanMentioned?: boolean } {
  const all = `${title}\n${body}`;
  if (PAKISTANI_APPLICANTS.test(all)) return { countries: ["Pakistan"], pakistanMentioned: true };
  const reserved = RESERVED_FOR.exec(title) ?? YOUNG_DEMONYMS.exec(title);
  const demonym = reserved?.[1] ?? reserved?.[2];
  if (demonym) return { countries: [NATIONALITIES[demonym.toLowerCase()] ?? demonym] };
  const local = LOCAL_ENTITIES.exec(title);
  if (local) return { countries: [COUNTRY_ALIASES[local[1]] ?? local[1]] };
  if (OPEN_TO_ALL.test(all)) return { countries: [], openToAll: true };
  // A grant or job run by a body in one country is, unless it says otherwise, for people there.
  const host = hostCountry(title);
  if ((type === "grant" || type === "job") && host && host !== "Online") return { countries: [host] };
  // An internship in a named city ("Technical Internship in Delhi") is local hiring. Internships
  // named only by country (Mitacs in Canada, DAAD in Germany) often take internationals: left unstated.
  const city = Object.entries(CITIES).find(([c]) => new RegExp(`\\b${c}\\b`).test(title));
  if (type === "internship" && city) return { countries: [city[1]] };
  return { countries: [] };
}

/**
 * A programme restricted to women says so plainly ("for women", "female students only",
 * "women in STEM scholarship"). Mentions like "women are encouraged to apply" don't restrict.
 */
const WOMEN_ONLY = /\b(?:(?:only|exclusively) (?:for |open to )?(?:women|female|girls)|(?:women|female|girls)(?: students| applicants| candidates)?[- ]only|for (?:young )?(?:women|female (?:students|applicants|candidates|researchers|scientists|engineers)|girls))\b|\bwomen in (?:stem|tech|ai|science|engineering|computing)\b/i;
const WOMEN_ENCOURAGED = /\b(?:women|female)[\w ]{0,30}(?:encouraged|especially welcome)\b/i;
export function womenOnly(text: string): boolean {
  return WOMEN_ONLY.test(text) && !WOMEN_ENCOURAGED.test(text);
}

/** Nationalities a listing is reserved for, when that is explicit in the title. */
const OTHER_NATIONALITY = /\bfor (?:young |aspiring |emerging )?(indian|nigerian|kenyan|ghanaian|african|bangladeshi|nepali|nepalese|sri lankan|egyptian|filipino|indonesian|vietnamese|american|u\.?s\.?|eu|european|british|canadian|australian|south african|ugandan|zambian|zimbabwean|ethiopian|rwandan|tanzanian|malaysian|chinese)s?\b|\byoung (nigerians|africans|kenyans|ghanaians|indians)\b/i;

const TYPE_RULES: [RegExp, OppType][] = [
  [/\bhackathons?\b|\bbuild-?a-?thon\b|\bdatathon\b|\bideathon\b|\bcodefest\b|\bgame jam\b/i, "hackathon"],
  [/\binternships?\b|\btraineeship\b/i, "internship"],
  [/\bfellowships?\b/i, "fellowship"],
  [/\bscholarships?\b|\bbursar(?:y|ies)\b|\bstudentships?\b|\btuition (?:waiver|free)\b/i, "scholarship"],
  [/\bgrants?\b|\bfunding (?:call|opportunity)\b|\bresearch award\b/i, "grant"],
  [/\bsummer school\b|\bwinter school\b|\bexchange program(?:me)?\b|\bconference\b|\bforum\b|\bsummit\b|\bcompetition\b|\bchallenge\b|\bhackathon\b|\bbootcamp\b|\bacademy\b|\blab\b|\bconvention\b|\bcongress\b|\bworkshop\b|\bprogram(?:me)?s?\b/i, "program"],
  [/\bjob\b|\bvacanc(?:y|ies)\b|\bhiring\b/i, "job"],
];

const LEVEL_RULES: [RegExp, Level[]][] = [
  [/\bpost-?doc(?:toral)?\b/i, ["phd"]],
  [/\bph\.?d\.?\b|\bdoctoral\b|\bdoctorate\b/i, ["master", "phd"]],
  [/\bmaster'?s?\b|\bm\.?sc\b|\bmba\b|\bllm\b|\bpostgraduate\b|\bgraduate program/i, ["bachelor", "master"]],
  [/\bundergraduate\b|\bbachelor'?s?\b|\bb\.?sc\b/i, ["bachelor"]],
];

const FIELD_RULES: [RegExp, string][] = [
  [/\b(ai|artificial intelligence|machine learning|computer science|computing|data science|software|cyber ?security|informatics|digital|tech)\b/i, "Computer Science"],
  [/\b(law|legal|human rights|llm)\b/i, "Law"],
  [/\bengineering\b/i, "Engineering"],
  [/\b(medicine|medical|mbbs|bds|health|nursing|pharmacy|public health)\b/i, "Medicine"],
  [/\b(business|mba|management|finance|economics|entrepreneurship)\b/i, "Business"],
  [/\b(public policy|governance|international relations|development studies|diplomacy)\b/i, "Public Policy"],
  [/\b(journalism|media|communications)\b/i, "Journalism"],
  [/\b(humanities|history|literature|philosophy|linguistics|classics|theology)\b/i, "Humanities"],
  [/\b(arts?|music|film|design|architecture|creative writing)\b/i, "Arts"],
  [/\b(social sciences?|sociology|psychology|anthropology|political science)\b/i, "Social Sciences"],
  [/\b(agricultur\w*|food security|veterinary)\b/i, "Agriculture"],
  [/\b(climate|environment(?:al)?|sustainability|energy)\b/i, "Environmental Science"],
  [/\b(education|teaching|teacher)\b/i, "Education"],
  [/\b(physics|chemistry|biology|mathematics|maths|neuroscience|life sciences)\b/i, "Science"],
];

const SKILLS = ["research", "leadership", "community", "python", "javascript", "data", "writing", "engineering", "entrepreneurship", "policy", "machine learning", "public speaking"];

const DOC_RULES: [RegExp, string][] = [
  [/\b(cv|curriculum vitae|resume|résumé)\b/i, "CV"],
  [/\btranscripts?\b|\bacademic records?\b/i, "Transcripts"],
  [/\b(motivation letter|letter of motivation|statement of purpose|personal statement|cover letter|essay)\b/i, "Statement of purpose"],
  [/\b(recommendation|reference) letters?\b|\breferees?\b|\bletters? of (recommendation|reference)\b/i, "Recommendation letters"],
  [/\b(ielts|toefl|english (language )?proficiency|duolingo)\b/i, "English proficiency proof"],
  [/\bpassport\b/i, "Passport copy"],
];

const MONEY = /(?:(US\$|\$|€|£)\s?(\d[\d,]*(?:\.\d+)?)|\b(USD|EUR|GBP|PKR|Rs\.?)\s?(\d[\d,]*(?:\.\d+)?))(\s?(?:k|million)\b)?/gi;

/** Largest stated sum of at least 100 (smaller figures are fees, not funding). */
export function largestAmount(text: string): string | undefined {
  let best: { v: number; s: string } | undefined;
  for (const m of text.matchAll(MONEY)) {
    const num = Number((m[2] ?? m[4]).replace(/,/g, "")) * (/million/i.test(m[5] ?? "") ? 1e6 : /k/i.test(m[5] ?? "") ? 1e3 : 1);
    if (!Number.isFinite(num) || num < 100) continue;
    if (!best || num > best.v) best = { v: num, s: m[0].replace(/[,.]$/, "").trim() };
  }
  return best?.s;
}

function fundingOf(text: string): string {
  const money = largestAmount(text);
  if (/\bfully[- ]funded\b|\bfull(?:y)? scholarship\b|\bfull tuition\b|\b100% scholarships?\b/i.test(text)) return money ? `Fully funded · ${money}` : "Fully funded";
  if (/\bpartial(?:ly)?[- ]funded\b|\bpartial scholarship\b/i.test(text)) return money ? `Partially funded · ${money}` : "Partially funded";
  return money ? `Up to ${money}` : "See listing";
}

/** Strip " - Publisher" from news titles and return both parts. */
function splitPublisher(title: string): { title: string; publisher?: string } {
  const m = /^(.*\S)\s+[-–|]\s+((?:(?!\s[-–|]\s).){2,60})$/.exec(title);
  return m ? { title: m[1], publisher: m[2].trim() } : { title };
}

const LISTICLE = /^best\b|^(?:the\s+)?(?:top\s+)?\d+\+?\s+(?:best|top|global|latest|new|fully|international|scholarships|fellowships|opportunities)|^new scholarships at\b|\blist of\b|\bweekly roundup\b|\bscholarship opportunities currently open\b/i;
const OPPORTUNITY_WORD = /\b(hackathons?|scholarships?|fellowships?|internships?|grants?|bursar(?:y|ies)|studentships?|summer school|winter school|exchange|award|program(?:me)?|forum|conference|summit|competition|challenge|academy|leadership|traineeship)\b/i;

const CALL_TO_ACTION = /\b(apply|applications?|call for|registrations?|register|open for|now open|opens|invites?|calling|submit|deadline)\b/i;

export type Rejection = "listicle" | "not-an-opportunity" | "other-nationality" | "video" | "stale";

/** Decide whether a raw item is a concrete, applicable opportunity for a Pakistani student. */
export function rejectReason(item: RssItem, opts: { news?: boolean; now?: Date } = {}): Rejection | null {
  const { title, publisher } = splitPublisher(item.title);
  const t = opts.news ? title : item.title;
  if (/youtube/i.test(publisher ?? "") || /youtube\.com|youtu\.be/.test(item.link)) return "video";
  if (LISTICLE.test(t) || item.categories.some((c) => /roundup|round-up|list/i.test(c))) return "listicle";
  if (OTHER_NATIONALITY.test(t) && !/pakistan/i.test(t)) return "other-nationality";
  if (opts.news && !OPPORTUNITY_WORD.test(t)) return "not-an-opportunity";
  // Event news ("winner declared", "students unveil…") is not something you can still enter.
  if (opts.news && /\b(hackathon|competition|challenge|summit|conference)\b/i.test(t) && !CALL_TO_ACTION.test(t)) return "not-an-opportunity";
  if (opts.news && item.pubDate) {
    const at = Date.parse(item.pubDate);
    const now = (opts.now ?? new Date()).getTime();
    if (Number.isFinite(at) && now - at > 45 * 86_400_000) return "stale";
  }
  return null;
}

const STOP = new Set(["the", "for", "and", "of", "to", "in", "a", "an", "with", "on", "at", "by", "from", "now", "new", "its", "students", "student",
  "scholarship", "scholarships", "announces", "announced", "announce", "offers", "offer", "offered", "opens", "open", "applications", "application",
  "apply", "govt", "government", "program", "programme", "academic", "year", "fully", "funded"]);

/** Significant words of a title; nationality adjectives fold into their country. */
export function titleTokens(title: string): Set<string> {
  const words = splitPublisher(title).title.replace(/['’]s\b/g, "").replace(/\b20\d{2}(?:[-/]\d{2,4})?\b/g, " ").split(/[^A-Za-zÀ-ÿ0-9']+/);
  const out = new Set<string>();
  for (const w of words) {
    if (!w) continue;
    const folded = (ADJECTIVES[w] ?? w).toLowerCase();
    if (folded.length < 2 || STOP.has(folded)) continue;
    out.add(folded);
  }
  return out;
}

/** True when two titles very likely describe the same opportunity. */
export function sameStory(a: Set<string>, b: Set<string>): boolean {
  if (!a.size || !b.size) return false;
  let inter = 0;
  for (const t of a) if (b.has(t)) inter += 1;
  const jaccard = inter / (a.size + b.size - inter);
  return jaccard >= 0.6 || (inter >= 3 && jaccard >= 0.4);
}

/** Normalised title used to merge the same story reported by different sources. */
export function dedupeKey(title: string): string {
  return splitPublisher(title).title.toLowerCase().replace(/\b20\d{2}(?:[-/]\d{2,4})?\b/g, "").replace(/[^a-z0-9]+/g, " ").trim().split(" ").slice(0, 9).join(" ");
}

export function itemToOpportunity(item: RssItem, opts: { news?: boolean; defaultType?: OppType } = {}): Opportunity {
  const { title, publisher } = opts.news ? splitPublisher(item.title) : { title: item.title, publisher: undefined };
  const body = `${item.description}\n${item.content}`;
  const all = `${title}\n${body}`;
  const type = TYPE_RULES.find(([re]) => re.test(title))?.[1] ?? TYPE_RULES.find(([re]) => re.test(body))?.[1] ?? opts.defaultType ?? "scholarship";
  const levels = [...new Set(LEVEL_RULES.filter(([re]) => re.test(title)).flatMap(([, l]) => l))];
  const field = FIELD_RULES.map(([re, f]) => ({ f, at: title.search(re) })).filter((x) => x.at >= 0).sort((a, b) => a.at - b.at)[0]?.f;
  const documents = DOC_RULES.filter(([re]) => re.test(body)).map(([, d]) => d);
  const summary = (item.description || item.content)
    .replace(/The post .* first appeared on .*\.?$/i, "")
    .replace(new RegExp(`^${title.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*`, "i"), "")
    .trim();

  return {
    id: `live-${item.sourceId}-${simpleHash(item.link || item.title)}`,
    title: clip(title, 160),
    org: publisher ?? item.sourceName,
    type,
    ...eligibilityFromText(title, body, type),
    ...(womenOnly(`${title}
${body}`) ? { genders: ["female" as const] } : {}),
    levels: levels.length === 3 ? [] : levels,
    fields: field ? [field] : [],
    skills: SKILLS.filter((s) => new RegExp(`\\b${s}\\b`, "i").test(all)),
    deadline: parseDeadline(body) ?? parseDeadline(title),
    amount: fundingOf(all),
    summary: clip(summary || (publisher ? `Reported by ${publisher}.` : title), 400),
    essayPrompt: `Why do you want to join ${title.replace(/\s*[|(].*$/, "").slice(0, 90)}, and how will it move your goals forward?`,
    documents: documents.length ? documents : ["CV", "Transcripts", "Statement of purpose"],
    applyUrl: item.link,
    verified: "live",
    hostCountry: hostCountry(title),
    source: item.sourceName,
    publishedAt: Number.isFinite(Date.parse(item.pubDate)) ? new Date(item.pubDate).toISOString() : undefined,
  };
}

function simpleHash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return (h >>> 0).toString(36);
}

/* ── Who can apply: listings written for another nationality or region ─────────────── */
const DEMONYMS: [RegExp, string][] = [
  [/southern africans?/, "Southern Africa"], [/south africans?/, "South Africa"], [/(?:sub-saharan |west |east )?africans?/, "Africa"],
  [/indians?/, "India"], [/nigerians?/, "Nigeria"], [/kenyans?/, "Kenya"], [/ghanaians?/, "Ghana"], [/bangladeshis?/, "Bangladesh"],
  [/nepal[ie]s[e]?|nepalis?/, "Nepal"], [/sri lankans?/, "Sri Lanka"], [/egyptians?/, "Egypt"], [/filipinos?|filipinas?/, "Philippines"],
  [/indonesians?/, "Indonesia"], [/vietnamese/, "Vietnam"], [/cambodians?/, "Cambodia"], [/thais?/, "Thailand"], [/laotians?|lao/, "Laos"],
  [/burmese|myanmar/, "Myanmar"], [/malaysians?/, "Malaysia"], [/chinese/, "China"], [/japanese/, "Japan"], [/koreans?/, "Korea"],
  [/mongolians?/, "Mongolia"], [/afghans?|afghanistan/, "Afghanistan"], [/iranians?/, "Iran"], [/turkish/, "Turkey"], [/arabs?/, "Arab states"],
  [/palestinians?/, "Palestine"], [/syrians?/, "Syria"], [/ukrainians?/, "Ukraine"], [/sudanese/, "Sudan"], [/somalis?/, "Somalia"],
  [/ugandans?/, "Uganda"], [/zambians?/, "Zambia"], [/zimbabweans?/, "Zimbabwe"], [/ethiopians?/, "Ethiopia"], [/rwandans?/, "Rwanda"],
  [/tanzanians?/, "Tanzania"], [/cameroonians?/, "Cameroon"], [/senegalese/, "Senegal"], [/latin americans?/, "Latin America"],
  [/caribbeans?/, "Caribbean"], [/mexicans?/, "Mexico"], [/brazilians?/, "Brazil"], [/americans?|u\.?s\.?/, "USA"], [/canadians?/, "Canada"],
  [/british|uk/, "UK"], [/europeans?|eu/, "EU"], [/australians?/, "Australia"], [/asean/, "ASEAN"], [/central asians?/, "Central Asia"],
];
const WHO = "(?:students?|undergraduates?|graduates?|scholars?|researchers?|nationals?|citizens?|residents?|youths?|leaders?|women|girls|journalists?|professionals?|entrepreneurs?|startups?|developers?|applicants?|people)";
const INDIAN_STATES = /\b(tamil nadu|kerala|karnataka|maharashtra|telangana|andhra pradesh|west bengal|uttar pradesh|bihar|gujarat|rajasthan|odisha|assam|punjab government of india|delhi government)\b/i;
const COUNTRY_NAMES = /\b(?:in|from) (nigeria|kenya|ghana|india|bangladesh|nepal|sri lanka|egypt|the philippines|indonesia|vietnam|cambodia|uganda|zambia|zimbabwe|ethiopia|rwanda|tanzania|south africa|africa|afghanistan)\b/i;

/**
 * Countries or regions a listing is written for, when it's clearly not open to everyone
 * ("for Cambodian students", "Southern Africans", "Tamil Nadu plans…"). Empty when open or
 * when Pakistan is named as eligible.
 */
export function restrictedAudience(text: string): string[] {
  const t = ` ${text.toLowerCase().replace(/\s+/g, " ")} `;
  if (/\bpakistan(i|is)?\b/.test(t) && !/\bpakistan (offers|announces|grants|gives)\b[^.]*\bto\b/.test(t)) return [];
  if (/\b(worldwide|all nationalities|all countries|any nationality|international students from all|global south|developing countries)\b/.test(t)) return [];
  const out = new Set<string>();
  for (const [re, name] of DEMONYMS) {
    const d = re.source;
    const forWho = new RegExp(`\\b(?:for|to|among) (?:young |early[- ]career |emerging |aspiring |talented |outstanding )?(?:${d})(?: ${WHO})?\\b`);
    const whoOf = new RegExp(`\\b(?:${d}) ${WHO}\\b`);
    if (forWho.test(t) || whoOf.test(t)) out.add(name);
  }
  if (INDIAN_STATES.test(t)) out.add("India");
  const inCountry = /\bfor [^.]{0,60}\b(?:in|from) ([a-z ]+?)\b(?=[ ,.(]|$)/.exec(t) && COUNTRY_NAMES.exec(t);
  if (inCountry) {
    const c = inCountry[1].replace(/^the /, "");
    out.add(c.replace(/\b\w/g, (m) => m.toUpperCase()));
  }
  // Host countries ("…in the UK", "study in Germany") are where you go, not who may apply.
  return [...out];
}

/** News that reports on a programme rather than inviting applications: no deadline, no call to action. */
export function isNewsOnly(opp: { title: string; deadline: string | null; source?: string }): boolean {
  if (!/google news/i.test(opp.source ?? "")) return false;
  if (opp.deadline) return false;
  return !CALL_TO_ACTION.test(opp.title) && !/\b20\d\d\b.*\b(scholarships?|fellowships?|program(?:me)?|internships?)\b|\b(scholarships?|fellowships?|program(?:me)?|internships?)\b.*\b20\d\d\b/i.test(opp.title);
}

/** Shorten at a word boundary with an ellipsis, never mid-word. */
export function clip(text: string, max: number): string {
  const s = text.replace(/\s+/g, " ").trim();
  if (s.length <= max) return s;
  const cut = s.slice(0, max - 1);
  const at = cut.lastIndexOf(" ");
  return `${(at > max * 0.6 ? cut.slice(0, at) : cut).replace(/[\s,;:–—-]+$/, "")}…`;
}

/** Titles saved before clip() existed were cut at exactly 160 characters, often mid-word. */
export function tidyTitle(title: string): string {
  if (title.length < 159 || /[.!?)…]$/.test(title)) return title;
  const at = title.lastIndexOf(" ");
  return `${(at > 100 ? title.slice(0, at) : title).replace(/[\s,;:–—-]+$/, "")}…`;
}
