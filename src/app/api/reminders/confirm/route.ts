import { confirmEmail } from "@/lib/reminders";

export const dynamic = "force-dynamic";

/** The link in the confirmation email (signed token, no sign-in needed). */
export async function GET(req: Request) {
  const email = await confirmEmail(new URL(req.url).searchParams.get("t") ?? "");
  const safe = (email ?? "").replace(/[<>&"]/g, "");
  const body = email
    ? `<h1>Confirmed ✓</h1><p>Qadam will now email ${safe} when deadlines get close and when new opportunities fit you. Every email has a one-tap unsubscribe link.</p>`
    : `<h1>This link isn't valid.</h1><p>Open Qadam → Reminders and press Save to get a new confirmation email.</p>`;
  return new Response(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Qadam reminders</title></head><body style="font-family:Arial,sans-serif;max-width:520px;margin:60px auto;padding:0 20px;color:#000">${body}<p><a href="/reminders" style="color:#000">Reminder settings →</a></p></body></html>`,
    { status: email ? 200 : 400, headers: { "content-type": "text/html; charset=utf-8" } },
  );
}
