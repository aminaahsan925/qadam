import { NextResponse } from "next/server";

/**
 * Fallback for the PWA share sheet when the service worker isn't active yet:
 * forward shared text/links to the checker. (Images are handled by sw.js.)
 */
export async function POST(req: Request) {
  const form = await req.formData().catch(() => null);
  const text = [form?.get("title"), form?.get("text"), form?.get("url")].filter((v) => typeof v === "string" && v).join("\n");
  const to = new URL("/check", req.url);
  if (text) to.searchParams.set("text", text.slice(0, 1500));
  return NextResponse.redirect(to, 303);
}
