import { createClient, type SupabaseClient } from "@supabase/supabase-js";

export function requiredEnv(name: string): string {
  const value = process.env[name];
  if (!value) throw new Error(`${name} is not configured`);
  return value;
}

let adminClient: SupabaseClient | null = null;

/** Server-only Supabase client using the service role key. Never import this in client components. */
export function supabaseAdmin(): SupabaseClient {
  if (!adminClient) {
    adminClient = createClient(requiredEnv("SUPABASE_URL"), requiredEnv("SUPABASE_SERVICE_ROLE_KEY"), {
      auth: { persistSession: false, autoRefreshToken: false, detectSessionInUrl: false },
    });
  }
  return adminClient;
}
