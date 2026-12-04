import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { signIn, signOut } from "@/lib/auth";
import { checkPassword, createAccount, passwordProblem } from "@/lib/accounts";
import { clientIp, rateLimit, tooMany } from "@/lib/ratelimit";
import { DEMO_PROFILE } from "@/lib/store";
import { persistProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Email sign-in needs a password (hashed with scrypt). Google sign-in only happens through the
 * OAuth callback; this route never trusts a "provider" sent by the browser.
 * "demo" makes a fresh, throwaway account with a sample profile, so judges can look around.
 * Creating an account needs consent to the privacy policy and terms; the time is kept on the session.
 */
export async function POST(req: Request) {
  const body = (await req.json().catch(() => ({}))) as { action?: string; email?: string; name?: string; password?: string; consent?: boolean; withSample?: boolean };
  const action = body.action ?? "signin";
  if (action === "signout") {
    await signOut();
    return NextResponse.json({ ok: true });
  }
  const ip = clientIp(req);

  if (action === "demo") {
    const limit = await rateLimit(`auth-demo:${ip}`, 20, 3_600_000);
    if (!limit.ok) return tooMany(limit.retryAfterSec);
    const email = `demo-${randomBytes(5).toString("hex")}@demo.qadam.app`;
    const session = await signIn(email, "Demo Student", "email");
    // One round trip instead of two: the sample profile is saved with the account.
    if (body.withSample === true) await persistProfile(session, { ...DEMO_PROFILE, name: session.name || DEMO_PROFILE.name }).catch(() => null);
    return NextResponse.json({ ok: true, session, demo: true });
  }

  const email = String(body.email ?? "").trim().toLowerCase();
  const password = String(body.password ?? "");
  if (!EMAIL.test(email)) return NextResponse.json({ error: "Enter a valid email." }, { status: 400 });
  if (email.endsWith("@demo.qadam.app")) return NextResponse.json({ error: "Use “Try the demo” for a demo account." }, { status: 400 });
  const limit = await rateLimit(`auth:${email}`, 10, 15 * 60_000);
  const ipLimit = await rateLimit(`auth-ip:${ip}`, 40, 15 * 60_000);
  if (!limit.ok || !ipLimit.ok) return tooMany(Math.max(limit.retryAfterSec, ipLimit.retryAfterSec));

  if (action === "signup") {
    const name = String(body.name ?? "").trim().slice(0, 80);
    if (!name) return NextResponse.json({ error: "Enter your name." }, { status: 400 });
    if (body.consent !== true) return NextResponse.json({ error: "Please accept the privacy policy and terms to continue." }, { status: 400 });
    const problem = passwordProblem(password);
    if (problem) return NextResponse.json({ error: problem }, { status: 400 });
    const acct = await createAccount(email, name, password).catch((e: Error) => e);
    if (acct instanceof Error) return NextResponse.json({ error: acct.message }, { status: 503 });
    if (acct === "exists") return NextResponse.json({ error: "There's already an account with this email. Sign in instead." }, { status: 409 });
    const session = await signIn(acct.email, acct.name, "email", new Date().toISOString());
    return NextResponse.json({ ok: true, session, created: true });
  }

  const acct = await checkPassword(email, password);
  if (!acct) return NextResponse.json({ error: "Wrong email or password." }, { status: 401 });
  const session = await signIn(acct.email, acct.name, "email");
  return NextResponse.json({ ok: true, session });
}
