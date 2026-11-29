import { NextResponse } from "next/server";
import { OPPORTUNITIES } from "@/lib/opportunities";
import { rankFeed } from "@/lib/matcher";
import { getProfile } from "@/lib/store";

export const dynamic = "force-dynamic";

export async function GET() {
  const profile = await getProfile();
  const feed = rankFeed(profile, OPPORTUNITIES, new Date());
  return NextResponse.json({ count: feed.length, feed });
}
