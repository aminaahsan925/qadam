import { NextResponse } from "next/server";
import { reserveForGoogle } from "@/lib/accounts";
import { SESSION_COOKIE, SESSION_COOKIE_OPTIONS, makeSession, encodeSession, sessionEpoch } from "@/lib/auth";
import { log } from "@/lib/log";

export const dynamic = "force-dynamic";

/**
 * Completes the Google OAuth 2.0 flow: exchanges the authorization code for
 * tokens, reads the user's real name + email, writes the session cookie onto
 * the redirect response, and sends the user into the app.
 */
function publicOrigin(req: Request): string {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const origin = publicOrigin(req);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const error = url.searchParams.get("error");

  const fail = (reason: string) =>
    NextResponse.redirect(`${origin}/sign-in?error=${reason}`);

  if (error) return fail("google_denied");
  if (!code) return fail("google_no_code");

  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  if (!clientId || !clientSecret) return fail("google_unconfigured");

  // Verify the CSRF state cookie set when the flow started.
  const cookieState = req.headers
    .get("cookie")
    ?.split(/;\s*/)
    .find((c) => c.startsWith("qadam_oauth_state="))
    ?.split("=")[1];
  if (!cookieState || !state || cookieState !== state) return fail("google_state");

  const redirectUri = `${origin}/api/auth/google/callback`;

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return fail("google_token");
    const tokens = (await tokenRes.json()) as { access_token?: string };
    if (!tokens.access_token) return fail("google_token");

    const infoRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
      headers: { authorization: `Bearer ${tokens.access_token}` },
    });
    if (!infoRes.ok) return fail("google_userinfo");
    const info = (await infoRes.json()) as { email?: string; email_verified?: boolean; name?: string; given_name?: string };
    if (!info.email || info.email_verified === false) return fail("google_userinfo");
    // The sign-in page only starts the flow after the privacy/terms box is ticked; that choice travels in this cookie.
    const consented = req.headers.get("cookie")?.split(/;\s*/).includes("qadam_consent=1");
    if (!consented) return fail("consent_required");

    await reserveForGoogle(info.email, info.name || info.email.split("@")[0]).catch(() => {});
    const session = makeSession(info.email, info.name || info.given_name || info.email.split("@")[0], "google", {
      consentAt: new Date().toISOString(),
      ep: await sessionEpoch(info.email),
    });
    const res = NextResponse.redirect(`${origin}/onboarding`);
    res.cookies.set(SESSION_COOKIE, encodeSession(session), SESSION_COOKIE_OPTIONS);
    res.cookies.set("qadam_oauth_state", "", { path: "/", maxAge: 0 });
    res.cookies.set("qadam_consent", "", { path: "/", maxAge: 0 });
    return res;
  } catch (e) {
    log.error("auth.google_exchange", e);
    return fail("google_exchange");
  }
}
