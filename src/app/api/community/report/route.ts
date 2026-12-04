import { NextResponse } from "next/server";
import { currentSession } from "@/lib/auth";
import { reportShared } from "@/lib/community";
import { rateLimit, tooMany } from "@/lib/ratelimit";

export const dynamic = "force-dynamic";

/** A student flags a community listing as a scam, wrong or closed. */
export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const limit = await rateLimit(`report:${session.email}`, 20, 60 * 60_000);
  if (!limit.ok) return tooMany(limit.retryAfterSec);
  const body = (await req.json().catch(() => ({}))) as { id?: string };
  const id = String(body.id ?? "");
  if (!/^shared-[\w-]{1,64}$/.test(id)) return NextResponse.json({ error: "Unknown listing." }, { status: 400 });
  const res = await reportShared(id, session.email);
  if (!res.ok) return NextResponse.json({ error: "Unknown listing." }, { status: 404 });
  return NextResponse.json({ ok: true, hidden: res.hidden });
}
