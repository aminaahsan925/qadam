/**
 * Outbound messages. Email goes through Brevo (free tier, a verified single
 * sender — no domain needed); WhatsApp through the Meta WhatsApp Cloud API.
 * Each sender reports "not_configured" instead of failing when its keys are absent.
 */

export type SendStatus = "sent" | "not_configured" | "unconfirmed" | "error";
export interface SendResult { channel: "email" | "whatsapp"; status: SendStatus; detail?: string }

export function emailConfigured(): boolean {
  return Boolean(process.env.BREVO_API_KEY?.trim() && process.env.REMINDER_FROM_EMAIL?.trim());
}
/**
 * WhatsApp stays off unless the operator turns it on with WHATSAPP_ENABLED=1. Numbers are
 * not verified yet (that needs an approved authentication template), so anyone could type
 * someone else's number: enable it only for a pilot where that risk is acceptable.
 */
export function whatsappConfigured(): boolean {
  return process.env.WHATSAPP_ENABLED === "1" && Boolean(process.env.WHATSAPP_TOKEN?.trim() && process.env.WHATSAPP_PHONE_ID?.trim());
}

async function post(url: string, headers: Record<string, string>, body: unknown, fetchImpl: typeof fetch): Promise<Response> {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15_000);
  try {
    return await fetchImpl(url, { method: "POST", headers: { "content-type": "application/json", accept: "application/json", ...headers }, body: JSON.stringify(body), signal: ctrl.signal });
  } finally {
    clearTimeout(t);
  }
}

export async function sendEmail(
  msg: { to: string; name?: string; subject: string; html: string; text: string; unsubscribeUrl?: string },
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  if (!emailConfigured()) return { channel: "email", status: "not_configured", detail: "Add BREVO_API_KEY and REMINDER_FROM_EMAIL in Vercel." };
  try {
    const res = await post(
      "https://api.brevo.com/v3/smtp/email",
      { "api-key": process.env.BREVO_API_KEY!.trim() },
      {
        sender: { name: "Qadam", email: process.env.REMINDER_FROM_EMAIL!.trim() },
        to: [{ email: msg.to, ...(msg.name ? { name: msg.name } : {}) }],
        subject: msg.subject,
        htmlContent: msg.html,
        textContent: msg.text,
        ...(msg.unsubscribeUrl ? { headers: { "List-Unsubscribe": `<${msg.unsubscribeUrl}>` } } : {}),
      },
      fetchImpl,
    );
    if (res.ok) return { channel: "email", status: "sent" };
    return { channel: "email", status: "error", detail: `Brevo HTTP ${res.status}: ${(await res.text()).slice(0, 200)}` };
  } catch (e) {
    return { channel: "email", status: "error", detail: (e as Error).message };
  }
}

/** WhatsApp template parameters can't contain newlines, tabs or long runs of spaces. */
export function waParam(text: string, max = 900): string {
  return text.replace(/[\r\n\t]+/g, " • ").replace(/ {2,}/g, " ").trim().slice(0, max);
}

/**
 * Business-initiated WhatsApp messages must use an approved template
 * (WHATSAPP_TEMPLATE, body "…{{1}}…{{2}}…": name, reminder line). Without one,
 * a plain text message is sent, which WhatsApp only delivers within 24 h of
 * the student messaging the number.
 */
export async function sendWhatsApp(
  msg: { to: string; name: string; line: string },
  fetchImpl: typeof fetch = fetch,
): Promise<SendResult> {
  if (!whatsappConfigured()) return { channel: "whatsapp", status: "not_configured", detail: "Add WHATSAPP_TOKEN and WHATSAPP_PHONE_ID in Vercel." };
  const version = process.env.WHATSAPP_API_VERSION?.trim() || "v23.0";
  const template = process.env.WHATSAPP_TEMPLATE?.trim();
  const body = template
    ? {
        messaging_product: "whatsapp",
        to: msg.to,
        type: "template",
        template: {
          name: template,
          language: { code: process.env.WHATSAPP_TEMPLATE_LANG?.trim() || "en" },
          components: [{ type: "body", parameters: [{ type: "text", text: waParam(msg.name, 60) }, { type: "text", text: waParam(msg.line) }] }],
        },
      }
    : { messaging_product: "whatsapp", to: msg.to, type: "text", text: { preview_url: true, body: `Assalam o alaikum ${msg.name}! ${msg.line}`.slice(0, 4000) } };
  try {
    const res = await post(
      `https://graph.facebook.com/${version}/${process.env.WHATSAPP_PHONE_ID!.trim()}/messages`,
      { authorization: `Bearer ${process.env.WHATSAPP_TOKEN!.trim()}` },
      body,
      fetchImpl,
    );
    if (res.ok) return { channel: "whatsapp", status: "sent" };
    return { channel: "whatsapp", status: "error", detail: `WhatsApp HTTP ${res.status}: ${(await res.text()).slice(0, 200)}` };
  } catch (e) {
    return { channel: "whatsapp", status: "error", detail: (e as Error).message };
  }
}

/** A plain WhatsApp text reply. Only delivered inside the 24 h window after the student messaged Qadam. */
export async function sendWhatsAppText(to: string, text: string, fetchImpl: typeof fetch = fetch): Promise<SendResult> {
  if (!whatsappConfigured()) return { channel: "whatsapp", status: "not_configured" };
  const version = process.env.WHATSAPP_API_VERSION?.trim() || "v23.0";
  try {
    const res = await post(
      `${process.env.WHATSAPP_API_BASE?.trim() || "https://graph.facebook.com"}/${version}/${process.env.WHATSAPP_PHONE_ID!.trim()}/messages`,
      { authorization: `Bearer ${process.env.WHATSAPP_TOKEN!.trim()}` },
      { messaging_product: "whatsapp", to, type: "text", text: { preview_url: false, body: text.slice(0, 4000) } },
      fetchImpl,
    );
    if (res.ok) return { channel: "whatsapp", status: "sent" };
    return { channel: "whatsapp", status: "error", detail: `WhatsApp HTTP ${res.status}: ${(await res.text()).slice(0, 200)}` };
  } catch (e) {
    return { channel: "whatsapp", status: "error", detail: (e as Error).message };
  }
}
