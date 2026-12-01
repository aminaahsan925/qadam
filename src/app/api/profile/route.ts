import { NextResponse } from "next/server";
import { validateProfile, DEMO_PROFILE } from "@/lib/store";
import { currentSession } from "@/lib/auth";
import { profileFor, persistProfile } from "@/lib/profile";

export const dynamic = "force-dynamic";

export async function GET() {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const rec = await profileFor(session);
  return NextResponse.json({ profile: rec.profile, email: session.email, own: rec.own, source: rec.source, updatedAt: rec.updatedAt ?? null });
}

export async function POST(req: Request) {
  const session = await currentSession();
  if (!session) return NextResponse.json({ error: "Sign in first." }, { status: 401 });
  const body = (await req.json().catch(() => null)) as Record<string, unknown> | null;

  // "Use a sample profile" lets someone explore the agent without typing everything.
  const input = body?.action === "sample" ? { ...DEMO_PROFILE, name: session.name || DEMO_PROFILE.name } : body;
  const result = validateProfile(input);
  if (!result.ok) return NextResponse.json({ errors: result.errors }, { status: 400 });

  const saved = await persistProfile(session, result.profile);
  if (!saved.cookie && !saved.kv) {
    return NextResponse.json({ error: "Couldn't save your profile. Please try again." }, { status: 500 });
  }
  return NextResponse.json({ ok: true, profile: result.profile, saved });
}
