import { cookies } from "next/headers";
import { SignJWT, jwtVerify } from "jose";
import { supabaseAdmin } from "./supabase";
import type { Profile } from "./types";

export const SESSION_COOKIE = "kc_session";
export const STATE_COOKIE = "kc_oauth_state";
export type AuthMethod = "password" | "kreative";

function jwtSecret(): Uint8Array {
  const value = process.env.APP_JWT_SECRET;
  if (!value || value.length < 16) throw new Error("APP_JWT_SECRET is not configured");
  return new TextEncoder().encode(value);
}

export function sessionCookie(maxAge: number) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge,
  };
}

export async function signSession(profileId: string, method: AuthMethod): Promise<string> {
  return new SignJWT({ method })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject(profileId)
    .setIssuedAt()
    .setExpirationTime("30d")
    .sign(jwtSecret());
}

export async function getSession(): Promise<{ profile: Profile; method: AuthMethod } | null> {
  const jar = await cookies();
  const token = jar.get(SESSION_COOKIE)?.value;
  if (!token) return null;
  try {
    const { payload } = await jwtVerify(token, jwtSecret());
    const sub = payload.sub;
    if (!sub) return null;
    const { data } = await supabaseAdmin().from("profiles").select("*").eq("id", sub).maybeSingle();
    if (!data) return null;
    return {
      profile: data as Profile,
      method: payload.method === "kreative" ? "kreative" : "password",
    };
  } catch {
    return null;
  }
}

export async function requireProfile(): Promise<Profile | null> {
  const session = await getSession();
  return session?.profile ?? null;
}

export async function findOrCreateProfile(input: {
  email: string;
  displayName?: string | null;
  kreativeSub?: string | null;
}): Promise<Profile> {
  const email = input.email.trim().toLowerCase();
  const admin = supabaseAdmin();

  if (input.kreativeSub) {
    const { data: bySub } = await admin.from("profiles").select("*").eq("kreative_sub", input.kreativeSub).maybeSingle();
    if (bySub) return bySub as Profile;
  }

  const { data: byEmail } = await admin.from("profiles").select("*").eq("email", email).maybeSingle();
  if (byEmail) {
    const patch: Record<string, unknown> = {};
    if (input.kreativeSub && !byEmail.kreative_sub) patch.kreative_sub = input.kreativeSub;
    if (input.displayName && !byEmail.display_name) patch.display_name = input.displayName;
    if (Object.keys(patch).length === 0) return byEmail as Profile;
    const { data: updated, error } = await admin.from("profiles").update(patch).eq("id", byEmail.id).select("*").maybeSingle();
    if (error) throw new Error(error.message);
    return (updated ?? byEmail) as Profile;
  }

  const { data: inserted, error } = await admin
    .from("profiles")
    .insert({ email, display_name: input.displayName ?? null, kreative_sub: input.kreativeSub ?? null })
    .select("*")
    .maybeSingle();
  if (error) throw new Error(error.message);
  return inserted as Profile;
}

export function ksBaseUrl(): string {
  return (
    process.env.KREATIVESEARCH_BASE_URL || "https://kreativesearch-its-not-a-hobby-project-vercel-stop-calling-it.vercel.app"
  ).replace(/\/+$/, "");
}

export function requestOrigin(req: Request): string {
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host");
  const proto = req.headers.get("x-forwarded-proto") ?? "https";
  return host ? `${proto}://${host}` : new URL(req.url).origin;
}
