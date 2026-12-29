import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { jsonError } from "@/lib/http";
import { supabaseAdmin } from "@/lib/supabase";
import type { CompiledProject } from "@/lib/types";

export async function GET() {
  const profile = await requireProfile();
  if (!profile) return jsonError(401, "unauthorized", "Log in to view deployments.");

  const admin = supabaseAdmin();
  const { data: rows, error } = await admin
    .from("compiled_projects")
    .select("*")
    .eq("user_id", profile.id)
    .order("created_at", { ascending: true })
    .limit(100);
  if (error) return jsonError(500, "load_failed", error.message);

  const all = (rows ?? []) as CompiledProject[];
  const totals = new Map<string, number>();
  for (const row of all) totals.set(row.source_id, (totals.get(row.source_id) ?? 0) + 1);
  const seen = new Map<string, number>();
  const enriched = all.map((row) => {
    const version = (seen.get(row.source_id) ?? 0) + 1;
    seen.set(row.source_id, version);
    return { ...row, version, versions: totals.get(row.source_id) ?? 1 };
  });

  let avgLatencyMs = 0;
  const ids = enriched.map((row) => row.id);
  if (ids.length > 0) {
    const { data: logRows } = await admin.from("compile_logs").select("latency_ms").in("project_id", ids);
    const logs = (logRows ?? []) as Array<{ latency_ms: number }>;
    if (logs.length > 0) {
      avgLatencyMs = Math.round(logs.reduce((sum, log) => sum + log.latency_ms, 0) / logs.length);
    }
  }

  const shipped = enriched
    .filter((project) => Boolean(project.github_repo_url) || Boolean(project.vercel_deploy_url))
    .sort((a, b) => (a.created_at < b.created_at ? 1 : -1));

  return NextResponse.json({
    shipped,
    stats: {
      compiles: enriched.length,
      shipped: shipped.length,
      live: shipped.filter((project) => Boolean(project.vercel_deploy_url)).length,
      avgLatencyMs,
    },
  });
}
