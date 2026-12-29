import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { jsonError } from "@/lib/http";
import { ksBaseUrl, requestOrigin, sessionCookie, STATE_COOKIE } from "@/lib/auth";

export async function GET(req: Request) {
  const clientId = process.env.KREATIVESEARCH_CLIENT_ID;
  if (!clientId) return jsonError(500, "oauth_not_configured", "KreativeSearch OAuth is not configured on this deployment.");
  const origin = requestOrigin(req);
  const redirectUri = `${origin}/api/auth/ks/callback`;
  const state = randomBytes(16).toString("hex");

  const url = new URL(`${ksBaseUrl()}/oauth/authorize`);
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", redirectUri);
  url.searchParams.set("mode", "login");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);

  const res = NextResponse.redirect(url);
  res.cookies.set(STATE_COOKIE, JSON.stringify({ state, redirectUri }), sessionCookie(60 * 10));
  return res;
}
