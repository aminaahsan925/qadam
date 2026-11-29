import { NextResponse } from "next/server";
import { getProfile, saveProfile, validateProfile } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  return NextResponse.json(await getProfile());
}

export async function POST(req: Request) {
  const body = await req.json().catch(() => null);
  const result = validateProfile(body);
  if (!result.ok) return NextResponse.json({ errors: result.errors }, { status: 400 });
  await saveProfile(result.profile);
  return NextResponse.json({ ok: true, profile: result.profile });
}
