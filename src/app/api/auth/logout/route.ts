import { NextResponse } from "next/server";
import { SESSION_COOKIE, STATE_COOKIE, sessionCookie } from "@/lib/auth";

export async function POST() {
  const res = NextResponse.json({ ok: true });
  res.cookies.set(SESSION_COOKIE, "", sessionCookie(0));
  res.cookies.set(STATE_COOKIE, "", sessionCookie(0));
  return res;
}
