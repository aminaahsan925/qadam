import type { Profile } from "../types.ts";
import { geminiKey, geminiToolTurn, geminiModels, explainGeminiError, type ToolCall } from "../gemini.ts";
import { replyLanguageRule, LANG_NAME } from "../language.ts";
import { rankFeed } from "../matcher.ts";
import { offlineAdvice } from "../advisor.ts";
import { TOOL_DECLARATIONS, runTool, type AgentContext } from "./tools.ts";
import { readMemory, memoryForPrompt } from "./memory.ts";
import { scanText } from "../verify.ts";

/** "Is this real?", or a pasted post with scam patterns: the fact-checker must run, whatever the model decides. */
export function needsFactCheck(text: string): boolean {
  if (/\b(is (this|it) (real|legit|genuine|fake|a scam)|real or fake|scam|fraud|fake|asli|naqli|sach(ch)?a? hai|dhoka)\b|اصلی|جعلی|فراڈ|دھوکہ/i.test(text)) return true;
  return scanText(text).filter((s) => s.kind === "bad").length >= 2;
}

/**
 * Qadam's agent loop (Gemini function calling). Each step Gemini sees the
 * conversation plus every tool result so far and decides what to do next:
 * call one or more tools (run in parallel), or answer. Every step is streamed
 * to the student, so they watch the agent work.
 */

export const MAX_STEPS = 7;
export interface ChatTurn { role: "user" | "assistant"; content: string }

export function agentSystemPrompt(profile: Profile, memory: string, now: Date, hasAttachment: boolean): string {
  const lang = profile.language ?? "en";
  return `
You are Qadam (قدم), an autonomous opportunity agent for Pakistani students. You don't just chat: you ACT for the student using your tools, then tell them what you did, like a caring older sibling who handles things.

Today is ${now.toISOString().slice(0, 10)}.

How you work:
- Turn the student's request into a goal and pursue it with tools. Don't ask for information you can look up; search first.
- Eligibility comes only from search_opportunities / check_eligibility (a rules engine). Never claim a student qualifies without it.
- Anything a student saw on social media, WhatsApp or an unfamiliar site: read_post (if they shared it) and ALWAYS verify_opportunity before telling them to apply. Warn clearly if it looks fake; never tell them to pay a fee.
- When the student picks or clearly wants an opportunity: make_plan for it. Offer draft_statement and review_document when useful.
- set_reminders only after the student says yes in this conversation (ask "Shall I remind you by email or WhatsApp?" once you've found something worth applying to).
- If they mention a fact about themselves (CGPA, city, need, goal), save it with update_profile; important worries or preferences with remember.
- You can call several tools in one step when they are independent.
- Qadam never submits applications: it prepares everything and the student submits on the official site, then you can mark_application.

Your final answer:
- ${replyLanguageRule(lang)} Write it in ${LANG_NAME[lang]}.
- Warm, specific, short (under ~150 words). Start with what you did/found, then the one next step for the student. Name opportunities by title. No tables. Light markdown only (bold, short lists).
- Acknowledge feelings (money worries, family pressure, self-doubt) genuinely before practical help.
- Never invent facts, numbers or deadlines that no tool returned.
${hasAttachment ? "\nThe student attached a file to this message. If it's a post/screenshot use read_post with useAttachment=true; if it's a CV or essay use review_document." : ""}

Student profile:
- ${profile.name}, ${profile.level} in ${profile.field}, CGPA ${profile.cgpa.toFixed(2)}, graduating ${profile.gradYear}, ${profile.city}, ${profile.country}
- Skills: ${profile.skills.join(", ") || "—"} · Needs financial support: ${profile.financialNeed ? "yes" : "no"}
- Goal: ${profile.goals || "—"} · Proud of: ${profile.achievements || "—"}

Memory:
${memory}
`.trim();
}

export async function runAgent(input: { ctx: AgentContext; messages: ChatTurn[] }): Promise<{ reply: string; model: string; steps: number }> {
  const { ctx } = input;
  const t0 = Date.now();
  const question = input.messages[input.messages.length - 1]?.content ?? "";

  const offline = async (note?: string) => {
    if (needsFactCheck(question) && !ctx.attachment) {
      // The fact-checker works without Gemini (rules + Google News); never answer a scam question with a random match.
      const r = (await runTool("verify_opportunity", JSON.stringify({ title: question.replace(/\s+/g, " ").slice(0, 160), postText: question, url: question.match(/https?:\/\/\S+/)?.[0] }), ctx, "offline-verify")) as { verdict?: string; summary?: string };
      const reply = r?.summary ?? "I couldn't check this post right now. Don't pay anyone or share your CNIC; confirm it on the official website first.";
      ctx.emit({ type: "reply", text: reply });
      ctx.emit({ type: "done", model: "offline", steps: 1, ms: Date.now() - t0 });
      return { reply, model: "offline", steps: 1 };
    }
    const answer = offlineAdvice(question, ctx.profile, rankFeed(ctx.profile, ctx.opportunities, ctx.now));
    const reply = note ? `${answer}\n\n— ${note} I answered from your matches instead.` : answer;
    ctx.emit({ type: "reply", text: reply });
    ctx.emit({ type: "done", model: "offline", steps: 0, ms: Date.now() - t0 });
    return { reply, model: "offline", steps: 0 };
  };
  if (!geminiKey()) return await offline();

  const memory = memoryForPrompt(await readMemory(ctx.session.email));
  const system = agentSystemPrompt(ctx.profile, memory, ctx.now, Boolean(ctx.attachment));
  const history = input.messages.slice(0, -1).map((m) => ({ role: m.role, content: m.content }));
  const last = input.messages[input.messages.length - 1];
  const userParts = ctx.attachment?.mimeType.startsWith("image/")
    ? [{ type: "text", text: last.content || "(sent an image)" }, { type: "image_url", image_url: { url: `data:${ctx.attachment.mimeType};base64,${ctx.attachment.data}` } }]
    : last.content + (ctx.attachment ? `\n\n[Attached file: ${ctx.attachment.name ?? ctx.attachment.mimeType}]` : "");
  const raw: unknown[] = [{ role: "user", content: userParts }];

  // One model for the whole loop: Gemini 3's thought signatures are model-specific.
  let models: string[] | undefined;
  let model = "";
  let toolSteps = 0;
  let verified = false;
  let planned = false;
  let bestMatch: string | undefined;
  const wantsPlan = /\bplan\b|tayyari|tayari|تیاری|منصوبہ|پلان/i.test(last.content);
  const mustVerify = needsFactCheck(last.content) && !ctx.attachment;
  for (let step = 0; step < MAX_STEPS; step++) {
    const finalStep = step === MAX_STEPS - 1;
    let turn;
    try {
      turn = await geminiToolTurn({
        system,
        messages: history,
        rawMessages: raw,
        tools: finalStep ? undefined : TOOL_DECLARATIONS,
        tier: "fast",
        models,
        temperature: 0.4,
        maxOutputTokens: 900,
        timeoutMs: 30_000,
        hedgeMs: step === 0 ? 6_000 : 12_000,
        fetchImpl: ctx.fetchImpl,
      });
    } catch (e) {
      if (step === 0) return await offline(explainGeminiError(e));
      const reply = "I did part of this, but Gemini stopped responding. Here's what I have so far; ask me again to continue.";
      ctx.emit({ type: "reply", text: reply });
      ctx.emit({ type: "done", model, steps: toolSteps, ms: Date.now() - t0 });
      return { reply, model, steps: toolSteps };
    }
    model = turn.model;
    models ??= [model, ...geminiModels("fast").filter((m) => m !== model)];
    const calls: ToolCall[] = (turn.message.tool_calls ?? []).filter((c) => c.type === "function" || c.function);
    if (!calls.length && mustVerify && !verified && !finalStep) {
      // The model answered from instinct; run the fact-checker so the student sees the evidence, then let it answer from that.
      verified = true;
      toolSteps += 1;
      const r = await runTool("verify_opportunity", JSON.stringify({ title: last.content.replace(/\s+/g, " ").slice(0, 160), postText: last.content, url: last.content.match(/https?:\/\/\S+/)?.[0] }), ctx, `auto-verify-${step}`);
      raw.push({ role: "user", content: `[Qadam's fact-checker ran on that post. Result: ${JSON.stringify(r).slice(0, 4000)}]\nNow give your final answer based on this evidence.` });
      continue;
    }
    if (!calls.length && wantsPlan && !planned && bestMatch && !finalStep) {
      // Asked for a plan, found a match, but stopped short: make the plan for the best match.
      planned = true;
      toolSteps += 1;
      const r = await runTool("make_plan", JSON.stringify({ id: bestMatch }), ctx, `auto-plan-${step}`);
      raw.push({ role: "user", content: `[Qadam prepared the plan for the best match. Result: ${JSON.stringify(r).slice(0, 3000)}]\nNow give your final answer: say what you found and that the plan is ready.` });
      continue;
    }
    if (!calls.length) {
      const reply = (turn.message.content ?? "").trim() || "Done.";
      ctx.emit({ type: "reply", text: reply });
      ctx.emit({ type: "done", model, steps: toolSteps, ms: Date.now() - t0 });
      return { reply, model, steps: toolSteps };
    }
    raw.push(turn.message);
    toolSteps += calls.length;
    if (calls.some((c) => c.function.name === "verify_opportunity")) verified = true;
    const results = await Promise.all(calls.map((c, i) => runTool(c.function.name, c.function.arguments, ctx, c.id || `call-${step}-${i}`)));
    if (calls.some((c) => c.function.name === "make_plan")) planned = true;
    calls.forEach((c, i) => {
      const res = results[i] as { results?: { id: string; eligible: boolean }[] };
      if (c.function.name === "search_opportunities") bestMatch ??= res?.results?.find((x) => x.eligible)?.id;
    });
    calls.forEach((c, i) => raw.push({ role: "tool", tool_call_id: c.id, name: c.function.name, content: JSON.stringify(results[i]).slice(0, 6000) }));
  }
  return { reply: "", model, steps: toolSteps };
}
