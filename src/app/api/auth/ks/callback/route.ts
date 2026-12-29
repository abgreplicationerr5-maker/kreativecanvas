import { NextResponse } from "next/server";
import { findOrCreateProfile, ksBaseUrl, sessionCookie, signSession, SESSION_COOKIE, STATE_COOKIE } from "@/lib/auth";

function fail(req: Request, code: string) {
  const res = NextResponse.redirect(new URL(`/account?auth_error=${encodeURIComponent(code)}`, req.url));
  res.cookies.set(STATE_COOKIE, "", sessionCookie(0));
  return res;
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  const oauthError = url.searchParams.get("error");
  if (oauthError) return fail(req, oauthError);
  if (!code || !state) return fail(req, "missing_code");

  let stored: { state?: string; redirectUri?: string } | null = null;
  try {
    const raw = req.headers.get("cookie")?.match(/(?:^|;\s*)kc_oauth_state=([^;]+)/)?.[1];
    if (raw) stored = JSON.parse(decodeURIComponent(raw)) as { state?: string; redirectUri?: string };
  } catch {
    stored = null;
  }
  if (!stored || !stored.state || stored.state !== state || !stored.redirectUri) return fail(req, "invalid_state");

  const clientId = process.env.KREATIVESEARCH_CLIENT_ID;
  const clientSecret = process.env.KREATIVESEARCH_CLIENT_SECRET;
  if (!clientId || !clientSecret) return fail(req, "oauth_not_configured");
  const base = ksBaseUrl();

  try {
    const tokenRes = await fetch(`${base}/api/oauth/token`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        grant_type: "authorization_code",
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: stored.redirectUri,
      }),
      cache: "no-store",
    });
    if (!tokenRes.ok) return fail(req, "token_exchange_failed");
    const tokenJson = (await tokenRes.json()) as { access_token?: string };
    if (!tokenJson.access_token) return fail(req, "token_exchange_failed");

    const infoRes = await fetch(`${base}/api/oauth/userinfo`, {
      headers: { Authorization: `Bearer ${tokenJson.access_token}` },
      cache: "no-store",
    });
    if (!infoRes.ok) return fail(req, "userinfo_failed");
    const info = (await infoRes.json()) as { sub?: string; email?: string; name?: string };
    if (!info.sub || !info.email) return fail(req, "userinfo_incomplete");

    const profile = await findOrCreateProfile({
      email: info.email,
      displayName: info.name ?? null,
      kreativeSub: info.sub,
    });
    const session = await signSession(profile.id, "kreative");
    const res = NextResponse.redirect(new URL("/account?signed_in=1", req.url));
    res.cookies.set(SESSION_COOKIE, session, sessionCookie(60 * 60 * 24 * 30));
    res.cookies.set(STATE_COOKIE, "", sessionCookie(0));
    return res;
  } catch {
    return fail(req, "oauth_failed");
  }
}
