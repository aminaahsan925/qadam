import { after } from "next/server";
import { analyzePost } from "@/lib/posts";
import { verifyOpportunity } from "@/lib/verify";
import { recordScam } from "@/lib/community";
import { kvIncr } from "@/lib/kv";
import { rateLimit } from "@/lib/ratelimit";
import { detectLang, type Lang } from "@/lib/language";
import { DEMO_PROFILE } from "@/lib/store";
import { appUrl } from "@/lib/reminders";
import { sendWhatsAppText, whatsappConfigured } from "@/lib/notify";
import { parseWebhook, validSignature, wantsCheck, formatVerdict, say, type IncomingMessage } from "@/lib/whatsapp-bot";
import { log } from "@/lib/log";
import { scamRisk } from "@/lib/scam";

const firstLine = (t: string) => (t.split(/\n/).map((l) => l.replace(/[^\p{L}\p{N} .,:&()'-]/gu, "").trim()).find((l) => l.length > 3) ?? "Forwarded post").slice(0, 90);

export const dynamic = "force-dynamic";
export const maxDuration = 60;

/** Meta calls this once when the webhook is set up, to prove the URL is ours. */
export async function GET(req: Request) {
  const q = new URL(req.url).searchParams;
  const token = process.env.WHATSAPP_VERIFY_TOKEN?.trim();
  if (token && q.get("hub.mode") === "subscribe" && q.get("hub.verify_token") === token) return new Response(q.get("hub.challenge") ?? "", { status: 200 });
  return new Response("Forbidden", { status: 403 });
}

/** Incoming WhatsApp messages: answer 200 right away, then check the post and reply. */
export async function POST(req: Request) {
  const raw = await req.text();
  if (!validSignature(raw, req.headers.get("x-hub-signature-256"), process.env.WHATSAPP_APP_SECRET?.trim())) return new Response("Bad signature", { status: 401 });
  if (!whatsappConfigured()) return new Response("ok");
  let body: unknown;
  try {
    body = JSON.parse(raw);
  } catch {
    return new Response("ok");
  }
  const origin = new URL(req.url).origin;
  for (const m of parseWebhook(body)) {
    // Meta retries deliveries; handle each message once.
    if ((await kvIncr(`wa:seen:${m.id}`, 86_400)) !== 1) continue;
    after(() => handle(m, origin).catch((e) => log.error("whatsapp", e)));
  }
  return new Response("ok");
}

async function handle(m: IncomingMessage, origin: string) {
  const lang: Lang = m.text.trim() ? detectLang(m.text, "en") : "en";
  const link = appUrl(origin);
  if (!wantsCheck(m)) {
    await sendWhatsAppText(m.from, `${say("intro", lang)}\n\n👣 ${link}`);
    return;
  }
  const limit = await rateLimit(`wa:${m.from}`, 10, 3_600_000);
  if (!limit.ok) {
    await sendWhatsAppText(m.from, say("slow", lang));
    return;
  }
  await sendWhatsAppText(m.from, say("checking", lang));
  try {
    const image = m.imageId ? await downloadImage(m.imageId) : undefined;
    const post = await analyzePost({ text: m.text || undefined, image }, { ...DEMO_PROFILE, language: lang });
    const replyLang = post.language ?? lang;
    const words = post.postText ?? m.text;
    // A scam often isn't a "real" opportunity, but it still deserves the full red verdict.
    const scammy = scamRisk(words).level !== "low";
    if ((!post.isOpportunity || !post.opportunity) && !scammy) {
      await sendWhatsAppText(m.from, post.reply?.trim() || say("notOpp", replyLang));
      return;
    }
    const o = post.opportunity ?? { title: firstLine(words), org: "", applyUrl: /https?:\/\/\S+/.exec(words)?.[0] ?? "", deadline: null, amount: "" };
    const check = await verifyOpportunity({ opp: o, postText: words.slice(0, 4000), lang: replyLang });
    await recordScam(o.title, check).catch(() => {});
    await sendWhatsAppText(m.from, formatVerdict(o.title, check, replyLang, link));
  } catch (e) {
    log.error("whatsapp", e);
    await sendWhatsAppText(m.from, say("busy", lang));
  }
}

/** Fetches a screenshot the student sent (WhatsApp media needs two authenticated calls). */
async function downloadImage(id: string): Promise<{ mimeType: string; data: string } | undefined> {
  const version = process.env.WHATSAPP_API_VERSION?.trim() || "v23.0";
  const auth = { authorization: `Bearer ${process.env.WHATSAPP_TOKEN!.trim()}` };
  const meta = await fetch(`https://graph.facebook.com/${version}/${id}`, { headers: auth, signal: AbortSignal.timeout(10_000) });
  if (!meta.ok) return undefined;
  const { url, mime_type } = (await meta.json()) as { url?: string; mime_type?: string };
  if (!url || !mime_type?.startsWith("image/")) return undefined;
  const file = await fetch(url, { headers: auth, signal: AbortSignal.timeout(15_000) });
  if (!file.ok) return undefined;
  const bytes = Buffer.from(await file.arrayBuffer());
  if (bytes.length > 5_000_000) return undefined;
  return { mimeType: mime_type, data: bytes.toString("base64") };
}
