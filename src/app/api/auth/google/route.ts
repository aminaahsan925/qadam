import { NextResponse } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Starts the Google OAuth 2.0 flow by redirecting the browser to Google's
 * consent screen. The callback at /api/auth/google/callback completes it.
 *
 * Required env vars:
 *   GOOGLE_CLIENT_ID      - OAuth 2.0 client ID from Google Cloud Console
 *   GOOGLE_CLIENT_SECRET  - the matching client secret (used in the callback)
 *
 * The redirect URI is derived from the incoming request origin, so the same
 * code works on localhost and on the Vercel domain. Both origins' callback
 * URLs must be registered as Authorized redirect URIs in Google Cloud.
 */
function publicOrigin(req: Request): string {
  const h = req.headers;
  const host = h.get("x-forwarded-host") ?? h.get("host");
  const proto = h.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}

export async function GET(req: Request) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const origin = publicOrigin(req);

  if (!clientId) {
    return NextResponse.redirect(`${origin}/sign-in?error=google_unconfigured`);
  }
  if (new URL(req.url).searchParams.get("consent") !== "1") {
    return NextResponse.redirect(`${origin}/sign-in?error=consent_required`);
  }

  const redirectUri = `${origin}/api/auth/google/callback`;
  const state = crypto.randomUUID();

  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    response_type: "code",
    scope: "openid email profile",
    access_type: "online",
    include_granted_scopes: "true",
    prompt: "select_account",
    state,
  });

  const res = NextResponse.redirect(
    `https://accounts.google.com/o/oauth2/v2/auth?${params.toString()}`,
  );
  // Short-lived state cookie for CSRF protection, verified in the callback.
  res.cookies.set("qadam_oauth_state", state, {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    secure: true,
    maxAge: 600,
  });
  res.cookies.set("qadam_consent", "1", { httpOnly: true, sameSite: "lax", path: "/", secure: true, maxAge: 600 });
  return res;
}
