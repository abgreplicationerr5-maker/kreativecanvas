import { NextResponse } from "next/server";
import { errorMessage, jsonError, readJson } from "@/lib/http";
import { findOrCreateProfile, signSession, sessionCookie, SESSION_COOKIE } from "@/lib/auth";
import { supabaseAdmin } from "@/lib/supabase";

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export async function POST(req: Request) {
  const body = await readJson<{ email?: string; password?: string; full_name?: string }>(req);
  const email = (body?.email ?? "").trim().toLowerCase();
  const password = body?.password ?? "";
  const fullName = (body?.full_name ?? "").trim();
  if (!EMAIL_RE.test(email)) return jsonError(400, "invalid_email", "Enter a valid email address.");
  if (password.length < 8) return jsonError(400, "weak_password", "The password must be at least 8 characters long.");
  try {
    const admin = supabaseAdmin();
    const { error } = await admin.auth.admin.createUser({
      email,
      password,
      email_confirm: true,
      user_metadata: { full_name: fullName || null },
    });
    if (error) {
      const duplicate = /registered|exists/i.test(error.message);
      return jsonError(duplicate ? 409 : 400, duplicate ? "email_taken" : "signup_failed", duplicate ? "An account with this email already exists." : error.message);
    }
    const profile = await findOrCreateProfile({ email, displayName: fullName || null });
    const token = await signSession(profile.id, "password");
    const res = NextResponse.json({ user: profile, method: "password" });
    res.cookies.set(SESSION_COOKIE, token, sessionCookie(60 * 60 * 24 * 30));
    return res;
  } catch (error) {
    return jsonError(500, "signup_failed", errorMessage(error, "Could not create the account."));
  }
}
