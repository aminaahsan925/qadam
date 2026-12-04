import nodemailer, { type Transporter } from "nodemailer";

/**
 * Outbound messages. Email goes through SMTP (e.g. Gmail with an app password)
 * when SMTP_* is set, otherwise through Brevo (free tier, a verified single
 * sender, no domain needed); WhatsApp through the Meta WhatsApp Cloud API.
 * Each sender reports "not_configured" instead of failing when its keys are absent.
 */

export type SendStatus = "sent" | "not_configured" | "unconfirmed" | "error";
export interface SendResult { channel: "email" | "whatsapp"; status: SendStatus; detail?: string }

export type EmailProvider = "smtp" | "brevo";

/** SMTP wins when both are set: an operator who added SMTP_* meant to use it. */
export function emailProvider(): EmailProvider | null {
  if (process.env.SMTP_HOST?.trim() && process.env.SMTP_EMAIL?.trim() && process.env.SMTP_APP_PASSWORD?.trim()) return "smtp";
  if (process.env.BREVO_API_KEY?.trim() && process.env.REMINDER_FROM_EMAIL?.trim()) return "brevo";
  return null;
}

export function emailConfigured(): boolean {
  return emailProvider() !== null;
}

/** The address emails come from. Gmail rewrites any other From to the signed-in account, so SMTP uses SMTP_EMAIL. */
export function emailSender(): string | null {
  const p = emailProvider();
  return p === "smtp" ? process.env.SMTP_EMAIL!.trim() : p === "brevo" ? process.env.REMINDER_FROM_EMAIL!.trim() : null;
}

type MailTransport = Pick<Transporter, "sendMail">;
let transport: { key: string; t: MailTransport } | null = null;

/** Tests swap in a fake transport; pass null to go back to the real one. */
export function setMailTransportForTests(t: MailTransport | null): void {
  transport = t ? { key: "test", t } : null;
}

function smtpTransport(): MailTransport {
  const host = process.env.SMTP_HOST!.trim();
  const port = Number(process.env.SMTP_PORT?.trim() || 587);
  const user = process.env.SMTP_EMAIL!.trim();
  // Google shows app passwords in groups of four ("abcd efgh ..."); the spaces aren't part of it.
  const pass = process.env.SMTP_APP_PASSWORD!.replace(/\s+/g, "");
  const key = `${host}:${port}:${user}:${pass.length}`;
  if (transport && (transport.key === "test" || transport.key === key)) return transport.t;
  const t = nodemailer.createTransport({
    host,
    port,
    secure: port === 465, // 465 is TLS from the start; 587 upgrades with STARTTLS
    requireTLS: port !== 465,
    auth: { user, pass },
    connectionTimeout: 10_000,
    greetingTimeout: 10_000,
    socketTimeout: 15_000,
  });
  transport = { key, t };
  return t;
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
  const provider = emailProvider();
  if (!provider) return { channel: "email", status: "not_configured", detail: "Add SMTP_HOST, SMTP_EMAIL and SMTP_APP_PASSWORD (or BREVO_API_KEY and REMINDER_FROM_EMAIL) in Vercel." };
  if (provider === "smtp") {
    try {
      const from = process.env.SMTP_EMAIL!.trim();
      await smtpTransport().sendMail({
        from: { name: "Qadam", address: from },
        to: msg.name ? { name: msg.name, address: msg.to } : msg.to,
        subject: msg.subject,
        html: msg.html,
        text: msg.text,
        ...(msg.unsubscribeUrl ? { list: { unsubscribe: msg.unsubscribeUrl } } : {}),
      });
      return { channel: "email", status: "sent" };
    } catch (e) {
      const err = e as Error & { responseCode?: number; code?: string };
      // Never echo the password; nodemailer's messages don't include it, but keep the detail short.
      const hint = err.responseCode === 535 || err.code === "EAUTH" ? " (wrong email or app password; Gmail needs an app password, not your normal one)" : "";
      return { channel: "email", status: "error", detail: `SMTP ${err.responseCode ?? err.code ?? "error"}: ${err.message.slice(0, 200)}${hint}` };
    }
  }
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
