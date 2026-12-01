import { unsubscribe } from "@/lib/reminders";

export const dynamic = "force-dynamic";

/** One-click unsubscribe from the link in every reminder (signed token, no sign-in needed). */
export async function GET(req: Request) {
  const token = new URL(req.url).searchParams.get("t") ?? "";
  const email = await unsubscribe(token);
  const body = email
    ? `<h1>You're unsubscribed.</h1><p>Qadam won't send reminders to ${email.replace(/[<>&"]/g, "")} any more. You can turn them back on anytime from the Reminders page.</p>`
    : `<h1>This link isn't valid.</h1><p>Open Qadam → Reminders to change your settings.</p>`;
  return new Response(
    `<!doctype html><html><head><meta name="viewport" content="width=device-width,initial-scale=1"><title>Qadam reminders</title></head><body style="font-family:Arial,sans-serif;max-width:520px;margin:60px auto;padding:0 20px;color:#000">${body}<p><a href="/reminders" style="color:#000">Reminder settings →</a></p></body></html>`,
    { status: email ? 200 : 400, headers: { "content-type": "text/html; charset=utf-8" } },
  );
}
