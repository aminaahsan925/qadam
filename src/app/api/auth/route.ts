import { NextResponse } from "next/server";
import { signIn, signOut } from "@/lib/auth";

export const dynamic = "force-dynamic";

export async function POST(req: Request) {
  const body = await req.json().catch(() => ({}));
  const action = body.action as string | undefined;
  if (action === "signout") {
    await signOut();
    return NextResponse.json({ ok: true });
  }
  const email = (body.email as string | undefined)?.trim().toLowerCase();
  const name = (body.name as string | undefined)?.trim();
  const provider = (body.provider as "google" | "email" | undefined) ?? "email";
  if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return NextResponse.json({ error: "Enter a valid email" }, { status: 400 });
  }
  const session = await signIn(email, name || email.split("@")[0], provider);
  return NextResponse.json({ ok: true, session });
}
