import { currentSession } from "@/lib/auth";
import { currentProfile } from "@/lib/profile";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { allOpportunities } from "@/lib/discovery";
import { rankFeed } from "@/lib/matcher";
import { systemPrompt, type ChatMessage } from "@/lib/chat";
import { geminiKey, geminiStream, explainGeminiError } from "@/lib/gemini";
import { offlineAdvice } from "@/lib/advisor";
import { aiGuard } from "@/lib/ratelimit";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MAX_MESSAGES = 20;
const MAX_CHARS = 4000;

function cleanMessages(input: unknown): ChatMessage[] | null {
  if (!Array.isArray(input)) return null;
  const msgs = input
    .filter((m): m is ChatMessage => !!m && (m.role === "user" || m.role === "assistant") && typeof m.content === "string")
    .map((m) => ({ role: m.role, content: m.content.slice(0, MAX_CHARS) }))
    .filter((m) => m.content.trim().length > 0)
    .slice(-MAX_MESSAGES);
  return msgs.length && msgs[msgs.length - 1].role === "user" ? msgs : null;
}

const textResponse = (text: string, model: string) =>
  new Response(text, { headers: { "content-type": "text/plain; charset=utf-8", "x-qadam-model": model, "cache-control": "no-store" } });

export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return Response.json({ error: "Sign in to chat with Qadam." }, { status: 401 });
  const blocked = await aiGuard(session.email, "chat", 20, 60_000);
  if (blocked) return blocked;

  const body = (await req.json().catch(() => ({}))) as { messages?: unknown };
  const messages = cleanMessages(body.messages);
  if (!messages) return Response.json({ error: "Expected a conversation ending with a user message." }, { status: 400 });

  const profile = await currentProfile();
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const feed = rankFeed(profile, opportunities, new Date());
  const question = messages[messages.length - 1].content;

  let note = "";
  if (geminiKey()) {
    try {
      const { stream, model } = await geminiStream({
        // Shared posts are text from strangers: keep them out of the model's instructions.
        system: systemPrompt(profile, feed.filter((m) => m.eligible && m.confirmed && m.opportunity.verified !== "shared")),
        messages: messages.map((m) => ({ role: m.role, content: m.content })),
        temperature: 0.55,
        maxOutputTokens: 800,
      });
      return new Response(stream, { headers: { "content-type": "text/plain; charset=utf-8", "x-qadam-model": model, "cache-control": "no-store" } });
    } catch (e) {
      log.error("chat.gemini", e);
      note = explainGeminiError(e);
    }
  }
  const answer = offlineAdvice(question, profile, feed);
  return textResponse(note ? `${answer}\n\n— ${note} I answered from your matches instead.` : answer, "offline");
}
