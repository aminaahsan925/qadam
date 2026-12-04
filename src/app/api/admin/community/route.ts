import { NextResponse } from "next/server";
import { currentSession } from "@/lib/auth";
import { isAdmin, moderateShared, readAllShared } from "@/lib/community";

export const dynamic = "force-dynamic";

async function admin() {
  const session = await currentSession();
  return session && isAdmin(session.email) ? session : null;
}

export async function GET() {
  if (!(await admin())) return NextResponse.json({ error: "Not found." }, { status: 404 });
  return NextResponse.json({ items: await readAllShared() });
}

export async function POST(req: Request) {
  const session = await admin();
  if (!session) return NextResponse.json({ error: "Not found." }, { status: 404 });
  const body = (await req.json().catch(() => ({}))) as { id?: string; decision?: string };
  const decision = body.decision;
  if (decision !== "approve" && decision !== "reject" && decision !== "hide" && decision !== "delete") {
    return NextResponse.json({ error: "Unknown decision." }, { status: 400 });
  }
  const rec = await moderateShared(String(body.id ?? ""), decision, session.email);
  if (!rec) return NextResponse.json({ error: "Unknown listing." }, { status: 404 });
  return NextResponse.json({ ok: true, record: rec });
}
