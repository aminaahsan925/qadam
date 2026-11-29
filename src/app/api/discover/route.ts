import { NextResponse } from "next/server";
import { runDiscovery, readDiscovery } from "@/lib/discovery";

export const dynamic = "force-dynamic";
export const maxDuration = 60;

export async function GET() {
  return NextResponse.json(await readDiscovery());
}

export async function POST(req: Request) {
  const url = new URL(req.url);
  const auth = req.headers.get("authorization");
  const secret = process.env.CRON_SECRET;
  if (secret && auth !== `Bearer ${secret}` && url.searchParams.get("secret") !== secret) {
    return NextResponse.json({ error: "Unauthorised" }, { status: 401 });
  }
  const r = await runDiscovery();
  return NextResponse.json({ ok: true, newItems: r.newItems, errors: r.errors });
}
