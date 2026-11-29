import { NextResponse } from "next/server";
import { geminiPing } from "@/lib/gemini";
export const dynamic = "force-dynamic";
export async function GET() {
  return NextResponse.json(await geminiPing());
}
