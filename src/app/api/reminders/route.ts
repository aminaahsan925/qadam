import { NextResponse } from "next/server";
import { currentSession } from "@/lib/auth";
import { profileFor } from "@/lib/profile";
import { readContact, saveContact, normalizePhone, digestFor, deliver, sendConfirmation, type Contact } from "@/lib/reminders";
import { emailConfigured, whatsappConfigured } from "@/lib/notify";
import { rateLimit, tooMany } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

function origin(req: Request) {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  return host ? `${h.get("x-forwarded-proto") ?? "https"}://${host}` : new URL(req.url).origin;
}

/** What the browser may see: no internal timestamps beyond verification state. */
function publicContact(c: Contact) {
  return { email: c.email, name: c.name, phone: c.phone, emailOn: c.emailOn, whatsappOn: c.whatsappOn, language: c.language, emailVerified: Boolean(c.emailVerifiedAt) };
}

export async function GET(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const { profile } = await profileFor(session);
  const contact = await readContact(session.email);
  const preview = await digestFor(
    contact ?? { email: session.email, name: profile.name, emailOn: true, whatsappOn: false, language: profile.language ?? "en", consentAt: "", updatedAt: "" },
    { origin: origin(req), test: true, profile },
  );
  return NextResponse.json({
    contact: contact ? publicContact(contact) : { email: session.email, name: profile.name, emailOn: false, whatsappOn: false, language: profile.language ?? "en" },
    channels: { email: emailConfigured(), whatsapp: whatsappConfigured() },
    preview: preview ? { subject: preview.subject, items: preview.items, line: preview.line } : null,
  });
}

export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => ({}))) as { action?: string; phone?: string; emailOn?: boolean; whatsappOn?: boolean; consent?: boolean };
  const { profile } = await profileFor(session);

  if (body.action === "save") {
    const wantsAny = Boolean(body.emailOn || body.whatsappOn);
    if (wantsAny && body.consent !== true) return NextResponse.json({ error: "Please tick the consent box so Qadam may message you." }, { status: 400 });
    let phone: string | undefined;
    if (body.phone?.trim()) {
      const p = normalizePhone(body.phone);
      if (!p) return NextResponse.json({ error: "That number doesn't look right. Use a format like 0300 1234567 or +92 300 1234567." }, { status: 400 });
      phone = p;
    }
    if (body.whatsappOn && !whatsappConfigured()) return NextResponse.json({ error: "WhatsApp reminders aren't available yet. Use email for now." }, { status: 400 });
    if (body.whatsappOn && !phone) return NextResponse.json({ error: "Add your WhatsApp number to get WhatsApp reminders." }, { status: 400 });
    const prev = await readContact(session.email);
    const now = new Date().toISOString();
    const contact: Contact = {
      email: session.email,
      name: profile.name || session.name,
      phone,
      emailOn: Boolean(body.emailOn),
      whatsappOn: Boolean(body.whatsappOn && phone),
      language: profile.language ?? "en",
      consentAt: wantsAny ? prev?.consentAt || now : prev?.consentAt ?? "",
      updatedAt: now,
      lastSentAt: prev?.lastSentAt,
      // Every session proves the address: Google verified it, or the student typed the code we emailed to it.
      emailVerifiedAt: prev?.emailVerifiedAt ?? now,
      confirmSentAt: prev?.confirmSentAt,
    };
    await saveContact(contact);
    const confirmation = contact.emailOn && !contact.emailVerifiedAt && emailConfigured() ? await sendConfirmation(contact, origin(req)) : null;
    return NextResponse.json({ ok: true, contact: publicContact(contact), confirmation });
  }

  if (body.action === "test") {
    const limit = await rateLimit(`remind-test:${session.email}`, 3, 10 * 60_000);
    if (!limit.ok) return tooMany(limit.retryAfterSec);
    const contact = await readContact(session.email);
    if (!contact || (!contact.emailOn && !contact.whatsappOn)) return NextResponse.json({ error: "Turn on email or WhatsApp reminders first." }, { status: 400 });
    const digest = await digestFor(contact, { origin: origin(req), test: true, profile });
    if (!digest) return NextResponse.json({ error: "No eligible opportunities to remind you about yet." }, { status: 400 });
    const results = await deliver(contact, digest);
    const pending = results.findIndex((r) => r.status === "unconfirmed");
    if (pending >= 0 && emailConfigured()) results[pending] = await sendConfirmation(contact, origin(req));
    return NextResponse.json({ ok: true, results, subject: digest.subject });
  }
  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
