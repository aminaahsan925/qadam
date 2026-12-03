import { NextResponse } from "next/server";
import { signIn, signOut } from "@/lib/auth";
import { requestCode, verifyCode } from "@/lib/otp";
import { clientIp, rateLimit, tooMany } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Email sign-in in two steps:
 *   { action: "request", email }                     → emails a 6-digit code
 *   { action: "verify", email, code, name, consent } → checks it, then signs in
 * The provider is always "email" here; only the Google callback mints Google sessions.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { action?: string; email?: string; name?: string; code?: string; consent?: boolean };
  if (body.action === "signout") {
    await signOut();
    return NextResponse.json({ ok: true });
  }

  const email = body.email?.trim().toLowerCase();
  if (!email || !EMAIL.test(email) || email.length > 200) return NextResponse.json({ error: "Enter a valid email" }, { status: 400 });

  if (body.action === "request") {
    const ip = await rateLimit(`otp-ip:${clientIp(req)}`, 10, 60 * 60_000);
    const addr = await rateLimit(`otp-email:${email}`, 5, 60 * 60_000);
    if (!ip.ok || !addr.ok) return tooMany(Math.max(ip.retryAfterSec, addr.retryAfterSec));
    const r = await requestCode(email, { e2eSecret: req.headers.get("x-qadam-e2e") });
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: r.status });
    return NextResponse.json(r.delivered === "dev" ? { ok: true, devCode: r.devCode } : { ok: true });
  }

  if (body.action === "verify") {
    if (body.consent !== true) {
      return NextResponse.json({ error: "Please accept the privacy policy and terms to continue." }, { status: 400 });
    }
    const guard = await rateLimit(`otp-verify-ip:${clientIp(req)}`, 30, 60 * 60_000);
    if (!guard.ok) return tooMany(guard.retryAfterSec);
    const r = await verifyCode(email, String(body.code ?? ""));
    if (!r.ok) return NextResponse.json({ error: r.error }, { status: 400 });
    const name = body.name?.trim().slice(0, 80);
    const session = await signIn(email, name || email.split("@")[0], "email", new Date().toISOString());
    return NextResponse.json({ ok: true, session: { email: session.email, name: session.name } });
  }

  return NextResponse.json({ error: "Unknown action." }, { status: 400 });
}
