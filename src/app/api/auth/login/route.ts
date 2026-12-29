import { NextResponse } from "next/server";
import { errorMessage, jsonError, readJson } from "@/lib/http";
import { findOrCreateProfile, signSession, sessionCookie, SESSION_COOKIE } from "@/lib/auth";
import { requiredEnv } from "@/lib/supabase";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  const body = await readJson<{ email?: string; password?: string }>(req);
  const email = (body?.email ?? "").trim().toLowerCase();
  const password = body?.password ?? "";
  if (!EMAIL_RE.test(email)) return jsonError(400, "invalid_email", "Enter a valid email address.");
  if (!password) return jsonError(400, "missing_password", "Enter your password.");

  try {
    const url = `${requiredEnv("SUPABASE_URL")}/auth/v1/token?grant_type=password`;
    const anon = requiredEnv("SUPABASE_ANON_KEY");
    const res = await fetch(url, {
      method: "POST",
      headers: { apikey: anon, Authorization: `Bearer ${anon}`, "Content-Type": "application/json" },
      body: JSON.stringify({ email, password }),
      cache: "no-store",
    });
    if (!res.ok) {
      return jsonError(401, "invalid_credentials", "Incorrect email or password.");
    }
    const data = (await res.json()) as { user?: { email?: string; user_metadata?: { full_name?: string } } };
    const profile = await findOrCreateProfile({
      email: data.user?.email ?? email,
      displayName: data.user?.user_metadata?.full_name ?? null,
    });
    const token = await signSession(profile.id, "password");
    const out = NextResponse.json({ user: profile, method: "password" });
    out.cookies.set(SESSION_COOKIE, token, sessionCookie(60 * 60 * 24 * 30));
    return out;
  } catch (error) {
    return jsonError(500, "login_failed", errorMessage(error, "Could not log in."));
  }
}
