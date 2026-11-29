import { NextResponse } from "next/server";
import { currentUser } from "@/lib/auth";
import { getProfile } from "@/lib/store";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { allOpportunities } from "@/lib/discovery";
import { rankFeed } from "@/lib/matcher";
import { systemPrompt, type ChatMessage } from "@/lib/chat";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

const MODELS = ["gemini-2.0-flash", "gemini-2.0-flash-001", "gemini-1.5-flash", "gemini-1.5-flash-latest"];

export async function POST(req: Request) {
  const key = process.env.GEMINI_API_KEY?.trim();
  if (!key) {
    return NextResponse.json({ error: "Chat is offline: GEMINI_API_KEY is not set on the server." }, { status: 503 });
  }
  const body = (await req.json().catch(() => ({}))) as { messages?: ChatMessage[] };
  const messages = body.messages ?? [];
  if (messages.length === 0 || messages[messages.length - 1].role !== "user") {
    return NextResponse.json({ error: "Expected at least one user message." }, { status: 400 });
  }
  const user = await currentUser();
  const profile = user?.profile ?? (await getProfile());
  const { opportunities } = await allOpportunities(OPPORTUNITIES);
  const feed = rankFeed(profile, opportunities, new Date()).filter((m) => m.eligible);
  const system = systemPrompt(profile, feed);
  const contents = messages.map((m) => ({ role: m.role === "assistant" ? "model" : "user", parts: [{ text: m.content }] }));

  let lastErr: { status: number; body: string } | null = null;
  for (const model of MODELS) {
    const url = `https://generativelanguage.googleapis.com/v1beta/models/${model}:streamGenerateContent?key=${encodeURIComponent(key)}&alt=sse`;
    const res = await fetch(url, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({
        systemInstruction: { parts: [{ text: system }] },
        contents,
        generationConfig: { temperature: 0.55, maxOutputTokens: 700 },
      }),
    });
    if (res.ok && res.body) {
      const stream = new ReadableStream({
        async start(controller) {
          const reader = res.body!.getReader();
          const decoder = new TextDecoder();
          let buf = "";
          try {
            for (;;) {
              const { value, done } = await reader.read();
              if (done) break;
              buf += decoder.decode(value, { stream: true });
              let idx: number;
              while ((idx = buf.indexOf("\n\n")) >= 0) {
                const block = buf.slice(0, idx).trim();
                buf = buf.slice(idx + 2);
                if (!block.startsWith("data:")) continue;
                const payload = block.slice(5).trim();
                if (payload === "[DONE]") continue;
                try {
                  const j = JSON.parse(payload);
                  const text = j?.candidates?.[0]?.content?.parts?.map((p: any) => p.text).filter(Boolean).join("");
                  if (text) controller.enqueue(new TextEncoder().encode(text));
                } catch {}
              }
            }
          } finally {
            controller.close();
          }
        },
      });
      return new NextResponse(stream, { headers: { "content-type": "text/plain; charset=utf-8" } });
    }
    const txt = (await res.text()).slice(0, 400);
    lastErr = { status: res.status, body: txt };
    if (res.status !== 404) break;
  }
  return NextResponse.json({ error: `Gemini error ${lastErr?.status}: ${lastErr?.body?.slice(0, 200) ?? ""}` }, { status: 502 });
}
