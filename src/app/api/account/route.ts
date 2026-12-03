import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { currentSession, signOut } from "@/lib/auth";
import { deleteAccount, exportAccount } from "@/lib/account";
import { rateLimit, tooMany } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

/** Download everything Qadam keeps about you, as JSON. */
export async function GET() {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const data = await exportAccount(session.email, { signedInWith: session.provider, consentAt: session.consentAt ?? null });
  return new NextResponse(JSON.stringify(data, null, 2), {
    headers: { "content-type": "application/json; charset=utf-8", "content-disposition": 'attachment; filename="qadam-my-data.json"', "cache-control": "no-store" },
  });
}

/** Delete the account. The body must repeat the address, so a stray request can't do it. */
export async function DELETE(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const limit = await rateLimit(`delete:${session.email}`, 5, 60 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = (await req.json().catch(() => ({}))) as { confirmEmail?: string };
  if (String(body.confirmEmail ?? "").trim().toLowerCase() !== session.email) {
    return NextResponse.json({ error: "Type your email address exactly to confirm." }, { status: 400 });
  }
  await deleteAccount(session.email);
  await signOut();
  (await cookies()).delete("qadam_consent");
  return NextResponse.json({ ok: true });
}
