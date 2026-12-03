import type { Opportunity, Profile } from "./types.ts";
import { geminiKey, geminiJson } from "./gemini.ts";
import { replyLanguageRule, hasForeignScript, type Lang } from "./language.ts";
import { daysUntil } from "./matcher.ts";
import { kvGet, kvSet } from "./kv.ts";

/**
 * "Prepare me fully": a dated plan from today to the deadline, pointers for each question
 * to the application's own questions, and — for hackathons — project ideas
 * built on the student's real skills, team roles and a pitch outline.
 * Gemini writes it in the student's language; a rules-based plan is the fallback.
 */

export type StepKind = "research" | "docs" | "writing" | "practice" | "team" | "build" | "submit";
export interface PrepStep { id: string; title: string; detail: string; due: string; kind: StepKind; link?: string }
export interface PrepPlan {
  headline: string;
  language: Lang;
  deadline: string | null;
  steps: PrepStep[];
  /** For each application question: which of the student's facts to use. Never a written answer. */
  guides: { question: string; points: string[] }[];
  hackathon?: { ideas: { name: string; pitch: string; why: string }[]; team: string[]; pitch: string[] };
  tips: string[];
  via: "gemini" | "rules";
  generatedAt: string;
}

const KINDS: StepKind[] = ["research", "docs", "writing", "practice", "team", "build", "submit"];
const DAY = 86_400_000;

function hash(s: string): string {
  let h = 5381;
  for (let i = 0; i < s.length; i++) h = ((h << 5) + h) ^ s.charCodeAt(i);
  return (h >>> 0).toString(36);
}
const iso = (d: Date) => d.toISOString().slice(0, 10);

/** Target date to finish by: two days before the deadline, or three weeks out when there is none. */
function planWindow(opp: Opportunity, now: Date): { start: Date; end: Date; span: number } {
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const left = daysUntil(opp.deadline, now);
  const span = left === null ? 21 : Math.max(0, left - 2);
  return { start, end: new Date(start.getTime() + span * DAY), span };
}
const at = (w: { start: Date; span: number }, frac: number) => iso(new Date(w.start.getTime() + Math.round(w.span * frac) * DAY));

const T: Record<Lang, Record<string, string>> = {
  en: {
    headline: "Here's your plan — one step at a time, finished two days before the deadline.",
    read: "Read the official page and confirm you're eligible", readD: "Check eligibility, required documents and how to submit. Note anything that differs from this plan.",
    refs: "Ask two teachers for reference letters", refsD: "Give them two weeks, your CV and this opportunity's link. Follow up politely after a week.",
    docs: "Collect your documents", docsD: "Get these ready as clear PDFs:",
    attest: "Start attestations early", attestD: "HEC degree/transcript attestation and IBCC equivalence can take 2–3 weeks. Ask your university for an English-medium (MOI) letter if English proof is needed.",
    write: "Finish your statement", writeD: "Write it yourself from the statement plan, then read it aloud and change anything that doesn't sound like you.",
    answers: "Answer the application questions", answersD: "Pointers for each question are below. Answer in your own words with one real example each.",
    practice: "Practise the interview", practiceD: "Answer six likely questions out loud in Qadam's rehearser.",
    cv: "Tailor your CV for this role", cvD: "Put the most relevant project first and add numbers (users, accuracy, time saved).",
    portfolio: "Polish your GitHub / portfolio", portfolioD: "Pin your best two projects with a clear README and screenshots.",
    submit: "Submit on the official site", submitD: "Submit two days early, save the confirmation email, and screenshot the final page.",
    team: "Form your team", teamD: "3–4 people: a builder, a designer, someone who knows the problem, and a presenter.",
    idea: "Choose your idea and register", ideaD: "Pick one idea below, check the theme and rules, and register now — registrations often close before the event.",
    build: "Build the smallest working demo", buildD: "One core feature that works end to end beats five half-done ones.",
    demo: "Record the demo and make the pitch", demoD: "A 2-minute video and 5 slides: problem, user, demo, impact, team.",
    tip1: "Keep every document as a named PDF in one folder (e.g. Transcript_Sana.pdf).", tip2: "Never pay an agent to 'guarantee' a scholarship — real programmes don't charge fees.",
  },
  roman: {
    headline: "Yeh raha aap ka plan — ek ek qadam, deadline se do din pehle mukammal.",
    read: "Official page parhein aur eligibility confirm karein", readD: "Eligibility, documents aur submit karne ka tareeqa dekh lein.",
    refs: "Do teachers se reference letters maangein", refsD: "Unhein do hafte, apni CV aur is opportunity ka link dein. Aik hafte baad tameez se yaad dilayein.",
    docs: "Documents ikatthe karein", docsD: "Yeh sab saaf PDF mein tayyar rakhein:",
    attest: "Attestation jaldi shuru karein", attestD: "HEC attestation aur IBCC equivalence mein 2–3 hafte lag sakte hain. English proof ke liye university se MOI (English-medium) letter le lein.",
    write: "Apna statement mukammal karein", writeD: "Statement plan se khud likhein, phir aawaz se parhein aur jo aap jaisa na lage, badal dein.",
    answers: "Application ke sawalon ke jawab dein", answersD: "Har sawal ke liye neeche ishaare hain. Apne alfaaz mein, aik asli misaal ke saath jawab dein.",
    practice: "Interview ki practice karein", practiceD: "Qadam ke rehearser mein chhe sawalon ke jawab bol kar dein.",
    cv: "Is role ke liye CV tayyar karein", cvD: "Sab se relevant project upar rakhein aur numbers likhein (users, waqt ki bachat).",
    portfolio: "GitHub / portfolio behtar karein", portfolioD: "Apne do behtareen projects pin karein, saaf README aur screenshots ke saath.",
    submit: "Official site par submit karein", submitD: "Do din pehle submit karein, confirmation email sambhaal lein.",
    team: "Apni team banayein", teamD: "3–4 log: aik builder, aik designer, aik jo masla samajhta ho, aur aik presenter.",
    idea: "Idea chunein aur register karein", ideaD: "Neeche se aik idea chunein, theme aur rules check karein, aur abhi register karein.",
    build: "Sab se chhota chalta hua demo banayein", buildD: "Aik feature jo poori tarah chale, paanch adhooron se behtar hai.",
    demo: "Demo record karein aur pitch banayein", demoD: "2 minute ki video aur 5 slides: masla, user, demo, asar, team.",
    tip1: "Har document ko naam ke saath PDF bana kar aik folder mein rakhein.", tip2: "Kisi agent ko scholarship 'guarantee' ke paise na dein — asli programmes fees nahi letay.",
  },
  ur: {
    headline: "یہ رہا آپ کا پلان — ایک ایک قدم، ڈیڈ لائن سے دو دن پہلے مکمل۔",
    read: "آفیشل صفحہ پڑھیں اور اہلیت کی تصدیق کریں", readD: "اہلیت، دستاویزات اور جمع کرانے کا طریقہ دیکھ لیں۔",
    refs: "دو اساتذہ سے ریفرنس لیٹرز مانگیں", refsD: "انہیں دو ہفتے، اپنی سی وی اور اس موقع کا لنک دیں۔",
    docs: "دستاویزات اکٹھی کریں", docsD: "یہ سب صاف پی ڈی ایف میں تیار رکھیں:",
    attest: "تصدیق جلد شروع کریں", attestD: "ایچ ای سی تصدیق اور آئی بی سی سی ایکویویلنس میں 2–3 ہفتے لگ سکتے ہیں۔",
    write: "اپنا اسٹیٹمنٹ مکمل کریں", writeD: "اسٹیٹمنٹ پلان سے خود لکھیں، پھر بلند آواز میں پڑھیں اور ضرورت ہو تو بدلیں۔",
    answers: "درخواست کے سوالات کے جواب دیں", answersD: "ہر سوال کے لیے نیچے اشارے ہیں۔ اپنے الفاظ میں، ایک اصل مثال کے ساتھ جواب دیں۔",
    practice: "انٹرویو کی مشق کریں", practiceD: "قدم کے ریہرسر میں چھ سوالات کے جواب بول کر دیں۔",
    cv: "اس رول کے لیے سی وی تیار کریں", cvD: "سب سے متعلقہ پروجیکٹ اوپر رکھیں اور اعداد لکھیں۔",
    portfolio: "گٹ ہب / پورٹ فولیو بہتر کریں", portfolioD: "اپنے دو بہترین پروجیکٹس واضح README کے ساتھ پن کریں۔",
    submit: "آفیشل سائٹ پر جمع کرائیں", submitD: "دو دن پہلے جمع کرائیں اور تصدیقی ای میل محفوظ رکھیں۔",
    team: "اپنی ٹیم بنائیں", teamD: "3–4 لوگ: بلڈر، ڈیزائنر، مسئلہ سمجھنے والا، اور پریزنٹر۔",
    idea: "آئیڈیا چنیں اور رجسٹر کریں", ideaD: "نیچے سے ایک آئیڈیا چنیں، تھیم اور قواعد دیکھیں، اور ابھی رجسٹر کریں۔",
    build: "سب سے چھوٹا چلتا ہوا ڈیمو بنائیں", buildD: "ایک مکمل چلتا فیچر پانچ ادھوروں سے بہتر ہے۔",
    demo: "ڈیمو ریکارڈ کریں اور پچ بنائیں", demoD: "2 منٹ کی ویڈیو اور 5 سلائیڈز: مسئلہ، صارف، ڈیمو، اثر، ٹیم۔",
    tip1: "ہر دستاویز کو نام کے ساتھ پی ڈی ایف بنا کر ایک فولڈر میں رکھیں۔", tip2: "کسی ایجنٹ کو اسکالرشپ کی 'گارنٹی' کے پیسے نہ دیں۔",
  },
  pa: {
    headline: "ایہ رہا تہاڈا پلان — اک اک قدم، ڈیڈلائن توں دو دن پہلاں مکمل۔",
    read: "آفیشل صفحہ پڑھو تے اہلیت پکی کرو", readD: "اہلیت، کاغذات تے جمع کراون دا طریقہ ویکھ لوو۔",
    refs: "دو استاداں کولوں ریفرنس لیٹر منگو", refsD: "اوہناں نوں دو ہفتے، اپنی سی وی تے لنک دیو۔",
    docs: "کاغذات اکٹھے کرو", docsD: "ایہ سب صاف پی ڈی ایف وچ تیار رکھو:",
    attest: "تصدیق جلدی شروع کرو", attestD: "ایچ ای سی تصدیق تے آئی بی سی سی وچ 2–3 ہفتے لگ سکدے نیں۔",
    write: "اپنا سٹیٹمنٹ مکمل کرو", writeD: "سٹیٹمنٹ پلان توں آپ لکھو، فیر اونچی آواز وچ پڑھو تے لوڑ ہووے تے بدلو۔",
    answers: "سوالاں دے جواب دیو", answersD: "ہر سوال لئی تھلے اشارے نیں۔ اپنے لفظاں وچ، اک اصل مثال نال جواب دیو۔",
    practice: "انٹرویو دی مشق کرو", practiceD: "قدم دے ریہرسر وچ چھ سوالاں دے جواب بول کے دیو۔",
    cv: "ایس رول لئی سی وی تیار کرو", cvD: "سب توں متعلقہ پروجیکٹ اتے رکھو تے نمبر لکھو۔",
    portfolio: "گِٹ ہب / پورٹ فولیو سوہنا کرو", portfolioD: "اپنے دو بہترین پروجیکٹ واضح README نال پن کرو۔",
    submit: "آفیشل سائٹ تے جمع کراؤ", submitD: "دو دن پہلاں جمع کراؤ تے تصدیقی ای میل سانبھ کے رکھو۔",
    team: "اپنی ٹیم بناؤ", teamD: "3–4 بندے: بلڈر، ڈیزائنر، مسئلہ سمجھن والا، تے پریزنٹر۔",
    idea: "آئیڈیا چنو تے رجسٹر کرو", ideaD: "تھلے توں اک آئیڈیا چنو، تھیم تے اصول ویکھو، تے ہنے رجسٹر کرو۔",
    build: "سب توں نکا چلدا ڈیمو بناؤ", buildD: "اک پورا چلدا فیچر پنج ادھوریاں توں چنگا اے۔",
    demo: "ڈیمو ریکارڈ کرو تے پچ بناؤ", demoD: "2 منٹ دی ویڈیو تے 5 سلائیڈاں: مسئلہ، یوزر، ڈیمو، اثر، ٹیم۔",
    tip1: "ہر کاغذ نوں ناں نال پی ڈی ایف بنا کے اک فولڈر وچ رکھو۔", tip2: "کسے ایجنٹ نوں سکالرشپ دی 'گارنٹی' دے پیسے نہ دیو۔",
  },
};

const DOMAINS: [RegExp, string][] = [
  [/health|hospital|medic|doctor/i, "healthcare"],
  [/farm|agri|kisan|crop|wheat/i, "farmers"],
  [/educat|school|teach|student|learn/i, "education"],
  [/climate|flood|water|environment|energy/i, "climate & floods"],
  [/financ|bank|money|business|shop/i, "small businesses"],
];

export function hackathonIdeas(profile: Profile, opp: Opportunity) {
  const text = `${profile.goals} ${profile.achievements} ${opp.title} ${opp.summary}`;
  const domain = DOMAINS.find(([re]) => re.test(text))?.[1] ?? "students";
  const skill = profile.skills[0] ?? "web";
  const skill2 = profile.skills[1] ?? "data";
  return [
    { name: `${domain[0].toUpperCase()}${domain.slice(1)} helper in Urdu`, pitch: `A ${skill} app that answers ${domain} questions by voice in Urdu and Punjabi, built for people who don't read English.`, why: `Uses your ${skill} skills and speaks to a real gap in Pakistan.` },
    { name: `Smart alerts for ${domain}`, pitch: `A ${skill2}-driven dashboard that turns public data into SMS/WhatsApp alerts for ${domain}.`, why: `Shows impact with numbers — judges love a measurable outcome.` },
    { name: "Offline-first field tool", pitch: `A lightweight ${skill} tool that works without internet and syncs later — for areas with weak connectivity.`, why: "A real constraint most teams ignore, which makes your entry stand out." },
  ];
}

/** Deterministic plan, used when Gemini is unavailable and as the structure Gemini is asked to improve. */
/** Offline pointers: which of the student's own facts to draw on. The student writes the answer. */
function questionPoints(profile: Profile): string[] {
  return [
    "Answer the question in your first sentence.",
    profile.achievements.trim() ? `Use your example: ${profile.achievements.trim().slice(0, 160)}` : "Use one real example: a project, job or responsibility, and what changed because of it.",
    profile.goals.trim() ? `Link it to your goal: ${profile.goals.trim().slice(0, 120)}` : "Say what you want to do next and how this opportunity helps.",
  ];
}

export function rulesPlan(profile: Profile, opp: Opportunity, now: Date, lang: Lang): PrepPlan {
  const t = T[lang];
  const w = planWindow(opp, now);
  const steps: Omit<PrepStep, "id">[] = [];
  const add = (title: string, detail: string, frac: number, kind: StepKind, link?: string) => steps.push({ title, detail, due: at(w, frac), kind, link });
  const docs = opp.documents.join(", ");
  const abroad = opp.hostCountry && !/pakistan|online/i.test(opp.hostCountry);

  if (opp.type === "hackathon") {
    add(t.idea, t.ideaD, 0, "research", opp.applyUrl);
    add(t.team, t.teamD, 0.1, "team");
    add(t.build, t.buildD, 0.6, "build");
    add(t.demo, t.demoD, 0.85, "writing");
    add(t.submit, t.submitD, 1, "submit", opp.applyUrl);
  } else if (opp.type === "internship" || opp.type === "job") {
    add(t.read, t.readD, 0, "research", opp.applyUrl);
    add(t.cv, t.cvD, 0.2, "writing");
    add(t.portfolio, t.portfolioD, 0.35, "build");
    add(t.write, t.writeD, 0.5, "writing", "#statement");
    add(t.practice, t.practiceD, 0.75, "practice", `/rehearse/${opp.id}`);
    add(t.submit, t.submitD, 1, "submit", opp.applyUrl);
  } else {
    add(t.read, t.readD, 0, "research", opp.applyUrl);
    if (/recommend|reference/i.test(docs)) add(t.refs, t.refsD, 0.05, "docs");
    add(t.docs, `${t.docsD} ${docs}.`, 0.25, "docs");
    if (abroad) add(t.attest, t.attestD, 0.15, "docs");
    add(t.write, t.writeD, 0.45, "writing", "#statement");
    if (opp.questions?.length) add(t.answers, t.answersD, 0.55, "writing");
    if (opp.type === "scholarship" || opp.type === "fellowship") add(t.practice, t.practiceD, 0.75, "practice", `/rehearse/${opp.id}`);
    add(t.submit, t.submitD, 1, "submit", opp.applyUrl);
  }
  steps.sort((a, b) => a.due.localeCompare(b.due));
  return {
    headline: t.headline,
    language: lang,
    deadline: opp.deadline,
    steps: steps.map((s, i) => ({ ...s, id: `s${i + 1}` })),
    guides: (opp.questions ?? []).slice(0, 4).map((question) => ({ question, points: questionPoints(profile) })),
    hackathon: opp.type === "hackathon" ? { ideas: hackathonIdeas(profile, opp), team: [t.teamD], pitch: [t.demoD] } : undefined,
    tips: [t.tip1, t.tip2],
    via: "rules",
    generatedAt: now.toISOString(),
  };
}

const PLAN_SCHEMA = {
  type: "object",
  properties: {
    headline: { type: "string" },
    steps: {
      type: "array",
      items: {
        type: "object",
        properties: { title: { type: "string" }, detail: { type: "string" }, due: { type: "string" }, kind: { type: "string", enum: KINDS } },
        required: ["title", "detail", "due", "kind"],
      },
    },
    guides: { type: "array", items: { type: "object", properties: { question: { type: "string" }, points: { type: "array", items: { type: "string" } } }, required: ["question", "points"] } },
    hackathon: {
      type: "object",
      properties: {
        ideas: { type: "array", items: { type: "object", properties: { name: { type: "string" }, pitch: { type: "string" }, why: { type: "string" } }, required: ["name", "pitch", "why"] } },
        team: { type: "array", items: { type: "string" } },
        pitch: { type: "array", items: { type: "string" } },
      },
    },
    tips: { type: "array", items: { type: "string" } },
  },
  required: ["headline", "steps", "tips"],
};

const LANG_WORD: Record<Lang, string> = { en: "English", roman: "Roman Urdu", ur: "Urdu script", pa: "Punjabi (Shahmukhi script)" };

async function geminiPlan(profile: Profile, opp: Opportunity, now: Date, lang: Lang, base: PrepPlan): Promise<PrepPlan> {
  const w = planWindow(opp, now);
  const { cvText: _cv, ...facts } = profile;
  const { data } = await geminiJson<{ headline?: string; steps?: Partial<PrepStep>[]; guides?: { question: string; points: string[] }[]; hackathon?: PrepPlan["hackathon"]; tips?: string[] }>({
    system: [
      "You are Qadam, a warm, practical older-sibling counsellor for Pakistani students. You turn an opportunity into a concrete plan the student can follow.",
      replyLanguageRule(lang),
      `Write headline, step titles, step details and tips in ${LANG_WORD[lang]}. Write the question pointers in English (applications are in English).`,
      `Today is ${iso(w.start)}. Every step's "due" must be a YYYY-MM-DD date between ${iso(w.start)} and ${iso(w.end)}, in order. 5–8 steps, each specific and doable in a day or two.`,
      "Include Pakistan-specific practical steps when relevant: HEC degree/transcript attestation, IBCC equivalence, domicile and income certificates, passport timelines, English proficiency (IELTS, or a medium-of-instruction letter from the university), asking teachers for references early.",
      "For each question the opportunity actually asks (opportunity.questions), give 2–4 short pointers: which of the student's real facts to use and what the answer must cover. Do NOT write the answer or any sentence the student could paste; never invent numbers, awards or experiences.",
      opp.type === "hackathon"
        ? "This is a hackathon: give 3 project ideas that fit the theme and use the student's real skills, team roles (3–4), and a 5-point pitch outline."
        : "This is not a hackathon: omit the hackathon field.",
      "Tips: 2–3 short, honest tips (e.g. never pay agents who 'guarantee' scholarships).",
    ].join("\n"),
    prompt: JSON.stringify({
      opportunity: { title: opp.title, org: opp.org, type: opp.type, deadline: opp.deadline, where: opp.hostCountry, funding: opp.amount, documents: opp.documents, questions: opp.questions ?? [], summary: opp.summary },
      student: facts,
      draftPlan: base.steps.map((s) => ({ title: s.title, due: s.due, kind: s.kind })),
    }),
    schema: PLAN_SCHEMA,
    temperature: 0.5,
    maxOutputTokens: 2500,
    tier: "fast",
    timeoutMs: 30_000,
  });

  const lo = iso(w.start);
  const hi = iso(w.end);
  const steps = (data.steps ?? [])
    .filter((s) => s?.title && s.detail)
    .slice(0, 9)
    .map((s, i) => {
      const due = /^\d{4}-\d{2}-\d{2}$/.test(String(s.due)) ? String(s.due) : hi;
      const kind = KINDS.includes(s.kind as StepKind) ? (s.kind as StepKind) : "research";
      const link = kind === "practice" ? `/rehearse/${opp.id}` : kind === "submit" || kind === "research" ? opp.applyUrl : kind === "writing" && i < 6 ? "#statement" : undefined;
      return { id: `s${i + 1}`, title: String(s.title).slice(0, 140), detail: String(s.detail).slice(0, 500), due: due < lo ? lo : due > hi ? hi : due, kind, link };
    })
    .sort((a, b) => a.due.localeCompare(b.due));
  if (steps.length < 3) throw new Error("Plan too short");
  const visible = [data.headline ?? "", ...steps.map((s) => `${s.title} ${s.detail}`), ...(data.tips ?? [])].join(" ");
  if (hasForeignScript(visible, lang)) throw new Error("Mixed script");
  return {
    headline: String(data.headline ?? base.headline).slice(0, 300),
    language: lang,
    deadline: opp.deadline,
    steps,
    guides: (data.guides ?? []).filter((g) => g?.question && Array.isArray(g.points)).map((g) => ({ question: String(g.question), points: g.points.map(String).slice(0, 4) })).slice(0, 4),
    hackathon: opp.type === "hackathon" && data.hackathon?.ideas?.length ? { ideas: data.hackathon.ideas.slice(0, 3), team: (data.hackathon.team ?? []).slice(0, 5), pitch: (data.hackathon.pitch ?? []).slice(0, 6) } : base.hackathon,
    tips: (data.tips ?? base.tips).slice(0, 3),
    via: "gemini",
    generatedAt: now.toISOString(),
  };
}

export async function makePlan(profile: Profile, opp: Opportunity, opts: { owner: string; refresh?: boolean; now?: Date }): Promise<PrepPlan> {
  const now = opts.now ?? new Date();
  const lang: Lang = profile.language ?? "en";
  const key = `prep2:${hash(opts.owner)}:${opp.id}:${hash(JSON.stringify(profile))}:${iso(now)}`;
  if (!opts.refresh) {
    const hit = await kvGet<PrepPlan>(key);
    if (hit?.steps?.length) return hit;
  }
  const base = rulesPlan(profile, opp, now, lang);
  let plan = base;
  if (geminiKey()) {
    try {
      plan = await geminiPlan(profile, opp, now, lang, base);
    } catch (e) {
      console.warn(`[prepare] Gemini plan failed, using rules plan: ${(e as Error).message}`);
      plan = base;
    }
  }
  await kvSet(key, plan, plan.via === "gemini" ? 2 * 86_400 : 900);
  return plan;
}
