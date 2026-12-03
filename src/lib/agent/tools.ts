import type { Opportunity, Profile, OppType } from "../types.ts";
import type { Session } from "../auth.ts";
import type { Lang } from "../language.ts";
import { rankFeed, matchOpportunity } from "../matcher.ts";
import { titleTokens, sameStory } from "../extractor.ts";
import { analyzePost, fetchPageText } from "../posts.ts";
import { addShared, recordScam } from "../community.ts";
import { friendlyDetail } from "../friendly.ts";
import { makePlan } from "../prepare.ts";
import { writeStatement } from "../writer.ts";
import { reviewDocument, type DocType } from "../review.ts";
import { markSubmitted } from "../autoapply.ts";
import { sanitizePatch, mergeProfile } from "../onboard.ts";
import { readContact, saveContact, normalizePhone, sendConfirmation, type Contact } from "../reminders.ts";
import { emailConfigured } from "../notify.ts";
import { geminiSearch, geminiKey } from "../gemini.ts";
import { verifyOpportunity, type TrustCheck } from "../verify.ts";
import { updateMemory, type AgentAction } from "./memory.ts";

/** Everything a tool may touch. One per agent run. */
export interface AgentContext {
  session: Session;
  profile: Profile;
  lang: Lang;
  now: Date;
  origin: string;
  opportunities: Opportunity[];
  attachment?: { mimeType: string; data: string; name?: string };
  by: "chat" | "daily";
  emit: (e: AgentEvent) => void;
  fetchImpl?: typeof fetch;
}

export interface OppCard { id: string; title: string; org: string; type: string; score: number; eligible: boolean; deadline: string | null; daysLeft: number | null; amount: string }
export type AgentEvent =
  | { type: "step"; id: string; tool: string; label: string; status: "running" | "done" | "failed"; detail?: string }
  | { type: "card"; kind: "opportunities"; items: OppCard[] }
  | { type: "card"; kind: "trust"; title: string; check: TrustCheck }
  | { type: "card"; kind: "plan"; id: string; title: string; headline: string; steps: { title: string; due: string }[] }
  | { type: "reply"; text: string }
  | { type: "done"; model: string; steps: number; ms: number }
  | { type: "error"; message: string };

interface Tool {
  name: string;
  label: (args: Record<string, unknown>) => string;
  description: string;
  parameters: Record<string, unknown>;
  run: (args: Record<string, unknown>, ctx: AgentContext) => Promise<{ result: unknown; detail?: string }>;
}

const str = (v: unknown, max = 300) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const card = (m: ReturnType<typeof matchOpportunity>): OppCard => ({ id: m.opportunity.id, title: m.opportunity.title, org: m.opportunity.org, type: m.opportunity.type, score: m.score, eligible: m.eligible, deadline: m.opportunity.deadline, daysLeft: m.daysLeft, amount: m.opportunity.amount });

/** Find an opportunity by id, or by (part of) its title when the model passes a name. */
export function findOpportunity(ref: string, opps: Opportunity[]): Opportunity | null {
  const r = ref.trim().toLowerCase();
  if (!r) return null;
  const byId = opps.find((o) => o.id.toLowerCase() === r);
  if (byId) return byId;
  const tokens = titleTokens(ref);
  return opps.find((o) => o.title.toLowerCase() === r) ?? opps.find((o) => sameStory(titleTokens(o.title), tokens)) ?? opps.find((o) => o.title.toLowerCase().includes(r)) ?? null;
}

async function log(ctx: AgentContext, kind: AgentAction["kind"], text: string, oppId?: string) {
  await updateMemory(ctx.session.email, (m) => m.actions.push({ at: ctx.now.toISOString(), kind, text, oppId, by: ctx.by })).catch(() => {});
}

function need(ctx: AgentContext, ref: unknown): Opportunity {
  const opp = findOpportunity(str(ref, 200), ctx.opportunities);
  if (!opp) throw new Error(`No opportunity matches "${str(ref, 80)}". Use search_opportunities first and pass its id.`);
  return opp;
}

const TYPES: OppType[] = ["scholarship", "fellowship", "internship", "hackathon", "grant", "program", "job"];

export const TOOLS: Tool[] = [
  {
    name: "search_opportunities",
    label: (a) => `Searching opportunities${a.query ? ` for “${str(a.query, 40)}”` : ""}`,
    description: "Search every opportunity Qadam knows (curated, discovered today from 8 live sources, and posts other students shared), ranked by fit for THIS student with the rules engine. Returns ids, fit scores, eligibility and deadlines.",
    parameters: {
      type: "object",
      properties: {
        query: { type: "string", description: "Words to look for in the title/organisation/summary, e.g. 'Germany masters', 'AI', 'Chevening'. Optional." },
        type: { type: "string", enum: TYPES },
        country: { type: "string", description: "Host country to prefer, e.g. 'Germany'." },
        fullyFundedOnly: { type: "boolean" },
        withinDays: { type: "number", description: "Only deadlines within this many days." },
        includeIneligible: { type: "boolean", description: "Also return ones the student does not qualify for (with the reason)." },
        limit: { type: "number" },
      },
    },
    async run(a, ctx) {
      const q = str(a.query, 80).toLowerCase();
      // Level/degree words describe the student's goal, not text that must appear in a listing.
      const words = q.split(/\s+/).filter((w) => w.length > 2 && !/^(masters?|ms|mphil|phd|bachelors?|bs|degree|program(me)?s?|scholarships?|fully|funded|find|best|for|the|and|mein|aur|dhoondo|wale)$/.test(w));
      const ranked = rankFeed(ctx.profile, ctx.opportunities, ctx.now);
      const country = str(a.country, 40).toLowerCase();
      const run = (o: { eligibleOnly: boolean; funded: boolean; within: boolean; words: boolean }) => {
        let feed = o.eligibleOnly ? ranked.filter((m) => m.eligible) : ranked;
        if (a.type) feed = feed.filter((m) => m.opportunity.type === a.type);
        if (country) feed = feed.filter((m) => `${m.opportunity.hostCountry ?? ""} ${m.opportunity.title} ${m.opportunity.summary}`.toLowerCase().includes(country));
        if (o.funded) feed = feed.filter((m) => /fully|full scholarship|full tuition|stipend|all expenses|100%/i.test(`${m.opportunity.amount} ${m.opportunity.title} ${m.opportunity.summary}`));
        if (o.within && typeof a.withinDays === "number") feed = feed.filter((m) => m.daysLeft !== null && m.daysLeft >= 0 && m.daysLeft <= Number(a.withinDays));
        if (o.words && words.length) {
          const hay = (m: (typeof feed)[number]) => `${m.opportunity.title} ${m.opportunity.org} ${m.opportunity.summary} ${m.opportunity.hostCountry ?? ""} ${m.opportunity.fields.join(" ")}`.toLowerCase();
          const scored = feed.map((m) => ({ m, hits: words.filter((w) => hay(m).includes(w)).length })).filter((x) => x.hits > 0);
          feed = scored.sort((x, y) => y.hits - x.hits || y.m.score - x.m.score).map((x) => x.m);
        }
        return feed;
      };
      // Relax one filter at a time (never the country) instead of making the model retry blind.
      const tries: [string, Parameters<typeof run>[0]][] = [
        ["", { eligibleOnly: !a.includeIneligible, funded: Boolean(a.fullyFundedOnly), within: true, words: true }],
        ["without the keyword filter", { eligibleOnly: !a.includeIneligible, funded: Boolean(a.fullyFundedOnly), within: true, words: false }],
        ["including partly funded", { eligibleOnly: !a.includeIneligible, funded: false, within: true, words: false }],
        ["with any deadline", { eligibleOnly: !a.includeIneligible, funded: false, within: false, words: false }],
        ["including ones you don't qualify for yet (see blockers)", { eligibleOnly: false, funded: false, within: false, words: false }],
      ];
      let feed: ReturnType<typeof run> = [];
      let relaxed = "";
      for (const [label, o] of tries) {
        feed = run(o);
        if (feed.length) {
          relaxed = label;
          break;
        }
      }
      const items = feed.slice(0, Math.min(Number(a.limit) || 6, 10));
      if (items.length) ctx.emit({ type: "card", kind: "opportunities", items: items.map(card) });
      await log(ctx, "search", `Searched${q ? ` “${q}”` : ""}: ${feed.length} found`);
      return {
        detail: `${feed.length} found${relaxed ? ` (${relaxed.split(" (")[0]})` : ""}`,
        result: {
          total: feed.length,
          ...(relaxed ? { note: `Nothing matched every filter, so these are ${relaxed}. Tell the student that honestly.` } : {}),
          results: items.map((m) => ({ id: m.opportunity.id, title: m.opportunity.title, org: m.opportunity.org, type: m.opportunity.type, fit: m.score, eligible: m.eligible, deadline: m.opportunity.deadline, daysLeft: m.daysLeft, funding: m.opportunity.amount, host: m.opportunity.hostCountry, source: m.opportunity.verified, why: m.reasons.slice(0, 2), blockers: m.blockers })),
        },
      };
    },
  },
  {
    name: "check_eligibility",
    label: () => "Checking eligibility",
    description: "Check exactly whether the student qualifies for one opportunity, with every reason and blocker (CGPA, degree, field, domicile, nationality, deadline). Deterministic rules, never a guess.",
    parameters: { type: "object", properties: { id: { type: "string", description: "Opportunity id (or exact title)." } }, required: ["id"] },
    async run(a, ctx) {
      const opp = need(ctx, a.id);
      const m = matchOpportunity(ctx.profile, opp, ctx.now);
      return { detail: `${opp.title}: ${m.eligible ? `eligible · fit ${m.score}` : "not eligible"}`, result: { id: opp.id, title: opp.title, eligible: m.eligible, fit: m.score, reasons: m.reasons, blockers: m.blockers, daysLeft: m.daysLeft } };
    },
  },
  {
    name: "get_opportunity_details",
    label: () => "Reading the opportunity",
    description: "Full details of one opportunity: summary, funding, deadline, required documents, essay prompt, official link.",
    parameters: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    async run(a, ctx) {
      const o = need(ctx, a.id);
      return { detail: o.title, result: { id: o.id, title: o.title, org: o.org, type: o.type, summary: o.summary, funding: o.amount, deadline: o.deadline, documents: o.documents, essayPrompt: o.essayPrompt, applyUrl: o.applyUrl, host: o.hostCountry, source: o.verified } };
    },
  },
  {
    name: "read_post",
    label: () => "Reading the post",
    description: "Read an opportunity post the student shared (pasted text, a link, or the screenshot/file they attached to this message) into a structured listing, judge eligibility, and add it to the community feed. Call this first when the student shares a post.",
    parameters: { type: "object", properties: { text: { type: "string" }, url: { type: "string" }, useAttachment: { type: "boolean", description: "True to read the image the student attached." } } },
    async run(a, ctx) {
      const image = a.useAttachment && ctx.attachment?.mimeType.startsWith("image/") ? { mimeType: ctx.attachment.mimeType, data: ctx.attachment.data } : undefined;
      const v = await analyzePost({ text: str(a.text, 9000) || undefined, url: str(a.url, 500) || undefined, image }, ctx.profile, { now: ctx.now, fetchImpl: ctx.fetchImpl });
      if (!v.isOpportunity || !v.opportunity) return { detail: "Not an opportunity", result: { isOpportunity: false, reason: v.reason } };
      // A post the scam rules rate high-risk is never added to the shared pool (same rule as Check a post).
      const shared = v.opportunity.risk?.level === "high" ? null : await addShared(v.opportunity, ctx.session.email, ctx.now).catch(() => null);
      const opp = shared?.opportunity ?? v.opportunity;
      if (!ctx.opportunities.some((o) => o.id === opp.id)) ctx.opportunities.push(opp);
      const m = matchOpportunity(ctx.profile, opp, ctx.now);
      ctx.emit({ type: "card", kind: "opportunities", items: [card(m)] });
      return { detail: `${opp.title} · ${m.eligible ? "eligible" : "not eligible"}`, result: { id: opp.id, title: opp.title, org: opp.org, deadline: opp.deadline, funding: opp.amount, applyUrl: opp.applyUrl, eligible: m.eligible, fit: m.score, reasons: m.reasons, blockers: m.blockers, postText: str(a.text, 1500) } };
    },
  },
  {
    name: "verify_opportunity",
    label: () => "Fact-checking: is it real?",
    description: "Investigate whether an opportunity is genuine or a scam: scans for fee/guarantee/WhatsApp-only red flags, compares with programmes Qadam has verified, checks and opens the link, searches Google for the official programme and deadline. ALWAYS run this before encouraging a student to apply to something from social media.",
    parameters: { type: "object", properties: { id: { type: "string", description: "Opportunity id if known." }, title: { type: "string" }, org: { type: "string" }, url: { type: "string" }, postText: { type: "string", description: "The original post text, if any (scam patterns live there)." } } },
    async run(a, ctx) {
      const known = a.id ? findOpportunity(str(a.id, 200), ctx.opportunities) : null;
      const opp = known ?? { title: str(a.title, 200), org: str(a.org, 120), applyUrl: str(a.url, 500), deadline: null, amount: "" };
      if (!opp.title) throw new Error("Pass an id or a title.");
      const run = Math.random().toString(36).slice(2, 7);
      const check = await verifyOpportunity({
        opp, postText: str(a.postText, 4000) || undefined, lang: ctx.lang, now: ctx.now, fetchImpl: ctx.fetchImpl,
        onStep: (s) => ctx.emit({ type: "step", id: `verify-${run}-${s.id}`, tool: "verify_opportunity", label: `   ${s.label}`, status: s.status === "failed" ? "failed" : "done", detail: friendlyDetail(s.detail) }),
      });
      ctx.emit({ type: "card", kind: "trust", title: opp.title, check });
      await recordScam(opp.title, check, ctx.now).catch(() => {});
      await log(ctx, "verify", `Fact-checked “${opp.title}”: ${check.verdict.replace("_", " ")}`, known?.id);
      return { detail: `${check.verdict.replace("_", " ")} · ${check.score}/100`, result: { verdict: check.verdict, score: check.score, summary: check.summary, signals: check.signals.map((s) => `${s.kind}: ${s.text}`), officialUrl: check.officialUrl, officialDeadline: check.officialDeadline, closed: check.closed } };
    },
  },
  {
    name: "make_plan",
    label: () => "Building a step-by-step plan",
    description: "Make a dated, step-by-step preparation plan to the deadline for one opportunity (documents, attestation, references, essays, tests; for hackathons: ideas, team, pitch). Saved on the opportunity page.",
    parameters: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    async run(a, ctx) {
      const opp = need(ctx, a.id);
      const plan = await makePlan(ctx.profile, opp, { owner: ctx.session.email, now: ctx.now });
      ctx.emit({ type: "card", kind: "plan", id: opp.id, title: opp.title, headline: plan.headline, steps: plan.steps.map((s) => ({ title: s.title, due: s.due })) });
      await log(ctx, "plan", `Made a ${plan.steps.length}-step plan for “${opp.title}”`, opp.id);
      return { detail: `${plan.steps.length} steps`, result: { id: opp.id, headline: plan.headline, steps: plan.steps.map((s) => `${s.due}: ${s.title}`), tips: plan.tips.slice(0, 3), page: `/opportunity/${opp.id}#prepare` } };
    },
  },
  {
    name: "draft_statement",
    label: () => "Planning the personal statement",
    description: "Make a plan for the personal statement / essay for one opportunity: what each paragraph must do and which of the student's own facts belong there. Qadam never writes the statement itself; the student writes it from the plan on the opportunity page.",
    parameters: { type: "object", properties: { id: { type: "string" } }, required: ["id"] },
    async run(a, ctx) {
      const opp = need(ctx, a.id);
      const w = await writeStatement(ctx.profile, opp, { cacheScope: ctx.session.email, timeoutMs: 30_000 });
      await log(ctx, "draft", `Planned the statement for “${opp.title}”`, opp.id);
      return { detail: `${w.statement.split(/\s+/).length} words`, result: { id: opp.id, words: w.statement.split(/\s+/).length, opening: w.statement.slice(0, 500), page: `/opportunity/${opp.id}` } };
    },
  },
  {
    name: "review_document",
    label: () => "Reviewing the document",
    description: "Review the CV / statement / motivation letter the student attached to this message (or pasted text) against one opportunity: score, exact lines to change, what is missing.",
    parameters: { type: "object", properties: { id: { type: "string", description: "Opportunity to review against (optional)." }, docType: { type: "string", enum: ["cv", "statement", "motivation", "cover", "other"] }, text: { type: "string" } }, required: ["docType"] },
    async run(a, ctx) {
      const opp = a.id ? findOpportunity(str(a.id, 200), ctx.opportunities) : null;
      const file = ctx.attachment && /pdf|image/.test(ctx.attachment.mimeType) ? { mimeType: ctx.attachment.mimeType, data: ctx.attachment.data } : undefined;
      if (!file && !str(a.text)) throw new Error("No document attached. Ask the student to attach it with the 📎 button or paste it.");
      const r = await reviewDocument({ file, text: str(a.text, 20_000) || undefined, docType: a.docType as DocType, opp, profile: ctx.profile, fetchImpl: ctx.fetchImpl });
      await log(ctx, "review", `Reviewed their ${a.docType}${opp ? ` for “${opp.title}”` : ""}: ${r.score}/100`, opp?.id);
      return { detail: `${r.score}/100 · ${r.edits.length} edits`, result: { score: r.score, summary: r.summary, strengths: r.strengths, edits: r.edits.slice(0, 5), missing: r.missing } };
    },
  },
  {
    name: "set_reminders",
    label: () => "Setting up reminders",
    description: "Turn on deadline reminders by email and/or WhatsApp (7, 3 and 1 day before deadlines, plus new matches). ONLY call after the student clearly said yes in this conversation; for WhatsApp you need their number.",
    parameters: { type: "object", properties: { email: { type: "boolean" }, whatsapp: { type: "boolean" }, phone: { type: "string" }, studentAgreed: { type: "boolean", description: "True only if the student explicitly agreed to receive messages." } }, required: ["studentAgreed"] },
    async run(a, ctx) {
      if (a.studentAgreed !== true) return { detail: "Needs the student's OK", result: { saved: false, note: "Ask the student whether they want email and/or WhatsApp reminders first." } };
      const prev = await readContact(ctx.session.email);
      const phone = str(a.phone, 30) ? normalizePhone(str(a.phone, 30)) : prev?.phone ?? null;
      if (a.whatsapp && !phone) return { detail: "Needs a WhatsApp number", result: { saved: false, note: "Ask for their WhatsApp number (e.g. 0300 1234567)." } };
      const now = ctx.now.toISOString();
      const contact: Contact = {
        email: ctx.session.email, name: ctx.profile.name || ctx.session.name, phone: phone ?? undefined,
        emailOn: Boolean(a.email ?? prev?.emailOn ?? true), whatsappOn: Boolean(a.whatsapp && phone),
        language: ctx.lang, consentAt: prev?.consentAt || now, updatedAt: now, lastSentAt: prev?.lastSentAt,
        emailVerifiedAt: prev?.emailVerifiedAt ?? (ctx.session.provider === "google" ? now : undefined), confirmSentAt: prev?.confirmSentAt,
      };
      await saveContact(contact);
      const confirm = contact.emailOn && !contact.emailVerifiedAt && emailConfigured() ? await sendConfirmation(contact, ctx.origin) : null;
      await log(ctx, "reminder", `Turned on reminders (${[contact.emailOn && "email", contact.whatsappOn && "WhatsApp"].filter(Boolean).join(" + ")})`);
      return { detail: [contact.emailOn && "email", contact.whatsappOn && "WhatsApp"].filter(Boolean).join(" + "), result: { saved: true, email: contact.emailOn, whatsapp: contact.whatsappOn, emailNeedsConfirmation: Boolean(confirm), settingsPage: "/reminders" } };
    },
  },
  {
    name: "mark_application",
    label: (a) => (a.status === "submitted" ? "Marking it submitted" : "Updating the application"),
    description: "Record that the student submitted (or wants to snooze) an application, so reminders stop and the feed shows it.",
    parameters: { type: "object", properties: { id: { type: "string" }, status: { type: "string", enum: ["submitted", "prepared", "snoozed"] } }, required: ["id", "status"] },
    async run(a, ctx) {
      const opp = need(ctx, a.id);
      await markSubmitted(ctx.session.email, opp.id, a.status as "submitted", opp, ctx.now);
      await log(ctx, "status", `Marked “${opp.title}” as ${a.status}`, opp.id);
      return { detail: `${opp.title}: ${a.status}`, result: { ok: true } };
    },
  },
  {
    name: "update_profile",
    label: () => "Updating the profile",
    description: "Save new facts the student tells you about themselves (CGPA, degree, field, city, skills, goals, financial need, graduation year, achievements). Only facts they stated.",
    parameters: { type: "object", properties: { cgpa: { type: "number" }, level: { type: "string", enum: ["bachelor", "master", "phd"] }, field: { type: "string" }, city: { type: "string" }, gradYear: { type: "number" }, skills: { type: "array", items: { type: "string" } }, goals: { type: "string" }, achievements: { type: "string" }, financialNeed: { type: "boolean" } } },
    async run(a, ctx) {
      const patch = sanitizePatch(a);
      if (!Object.keys(patch).length) return { detail: "Nothing to change", result: { saved: false } };
      ctx.profile = { ...ctx.profile, ...mergeProfile(ctx.profile, patch) } as Profile;
      const { persistProfile } = await import("../profile.ts");
      await persistProfile(ctx.session, ctx.profile);
      await log(ctx, "note", `Updated profile: ${Object.keys(patch).join(", ")}`);
      return { detail: Object.keys(patch).join(", "), result: { saved: true, changed: patch } };
    },
  },
  {
    name: "remember",
    label: () => "Remembering this",
    description: "Remember something important the student told you for future conversations and daily follow-ups (a goal, a worry, a constraint like 'can't afford IELTS', a preference).",
    parameters: { type: "object", properties: { note: { type: "string" } }, required: ["note"] },
    async run(a, ctx) {
      const note = str(a.note, 240);
      if (!note) return { result: { saved: false } };
      await updateMemory(ctx.session.email, (m) => m.notes.push({ at: ctx.now.toISOString(), text: note }));
      return { detail: note.slice(0, 60), result: { saved: true } };
    },
  },
  {
    name: "web_search",
    label: (a) => `Searching Google: “${str(a.question, 50)}”`,
    description: "Search Google (with Gemini) for current facts Qadam doesn't have: official deadlines, requirements, IELTS waivers, university pages. Returns an answer with sources.",
    parameters: { type: "object", properties: { question: { type: "string" } }, required: ["question"] },
    async run(a, ctx) {
      if (!geminiKey()) throw new Error("Search needs Gemini.");
      const r = await geminiSearch(str(a.question, 400), { fetchImpl: ctx.fetchImpl });
      return { detail: `${r.sources.length} sources`, result: { answer: r.text.slice(0, 2500), sources: r.sources } };
    },
  },
  {
    name: "open_web_page",
    label: (a) => `Opening ${(() => { try { return new URL(str(a.url, 500)).hostname; } catch { return "a page"; } })()}`,
    description: "Open a public web page and read its text (e.g. an official programme page to confirm a deadline or requirement).",
    parameters: { type: "object", properties: { url: { type: "string" } }, required: ["url"] },
    async run(a, ctx) {
      const text = await fetchPageText(str(a.url, 500), ctx.fetchImpl);
      return { detail: `${text.length} characters read`, result: { text: text.slice(0, 4000) } };
    },
  },
];

export const TOOL_DECLARATIONS = TOOLS.map((t) => ({ type: "function", function: { name: t.name, description: t.description, parameters: t.parameters } }));

export async function runTool(name: string, rawArgs: string, ctx: AgentContext, callId: string): Promise<unknown> {
  const tool = TOOLS.find((t) => t.name === name);
  if (!tool) return { error: `Unknown tool ${name}` };
  let args: Record<string, unknown> = {};
  try {
    args = rawArgs ? (JSON.parse(rawArgs) as Record<string, unknown>) : {};
  } catch {
    return { error: "Arguments were not valid JSON." };
  }
  const label = tool.label(args);
  ctx.emit({ type: "step", id: callId, tool: name, label, status: "running" });
  try {
    const { result, detail } = await tool.run(args, ctx);
    ctx.emit({ type: "step", id: callId, tool: name, label, status: "done", detail });
    return result;
  } catch (e) {
    const message = (e as Error).message.slice(0, 200);
    ctx.emit({ type: "step", id: callId, tool: name, label, status: "failed", detail: friendlyDetail(message) });
    return { error: message };
  }
}
