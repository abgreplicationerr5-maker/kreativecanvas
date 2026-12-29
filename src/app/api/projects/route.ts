import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { errorMessage, jsonError } from "@/lib/http";
import { supabaseAdmin } from "@/lib/supabase";
import type { CompileLog, CompiledProject } from "@/lib/types";

export async function GET(req: Request) {
  const profile = await requireProfile();
  if (!profile) return jsonError(401, "unauthorized", "Log in to view compiled components.");

  const id = new URL(req.url).searchParams.get("id");
  const admin = supabaseAdmin();

  try {
    if (id) {
      const { data: row, error } = await admin
        .from("compiled_projects")
        .select("*")
        .eq("id", id)
        .eq("user_id", profile.id)
        .maybeSingle();
      if (error) throw new Error(error.message);
      if (!row) return jsonError(404, "project_not_found", "That compiled component was not found.");
      const project = row as CompiledProject;

      const { data: logRows } = await admin
        .from("compile_logs")
        .select("*")
        .eq("project_id", project.id)
        .order("created_at", { ascending: false });
      const { data: siblingRows } = await admin
        .from("compiled_projects")
        .select("*")
        .eq("user_id", profile.id)
        .eq("source_id", project.source_id)
        .order("created_at", { ascending: true });

      const siblings = (siblingRows ?? []) as CompiledProject[];
      const versions = siblings.map((item, index) => ({
        ...item,
        version: index + 1,
        versions: siblings.length,
      }));
      const current = versions.find((item) => item.id === project.id) ?? {
        ...project,
        version: versions.length || 1,
        versions: siblings.length || 1,
      };
      return NextResponse.json({ project: current, logs: (logRows ?? []) as CompileLog[], versions });
    }

    const { data: rows, error } = await admin
      .from("compiled_projects")
      .select("*")
      .eq("user_id", profile.id)
      .order("created_at", { ascending: false })
      .limit(100);
    if (error) throw new Error(error.message);
    const list = (rows ?? []) as CompiledProject[];

    const ascending = [...list].reverse();
    const counters = new Map<string, number>();
    const versionById = new Map<string, number>();
    const totals = new Map<string, number>();
    for (const item of ascending) {
      const next = (counters.get(item.source_id) ?? 0) + 1;
      counters.set(item.source_id, next);
      versionById.set(item.id, next);
    }
    for (const item of list) totals.set(item.source_id, (totals.get(item.source_id) ?? 0) + 1);

    const latencyByProject = new Map<string, { latency_ms: number; node_count: number }>();
    const ids = list.map((item) => item.id);
    if (ids.length > 0) {
      const { data: logRows } = await admin
        .from("compile_logs")
        .select("project_id, latency_ms, node_count, status, created_at")
        .in("project_id", ids)
        .order("created_at", { ascending: false });
      const logs = (logRows ?? []) as Array<Pick<CompileLog, "project_id" | "latency_ms" | "node_count" | "status" | "created_at">>;
      for (const log of logs) {
        if (log.status !== "success") continue;
        if (!latencyByProject.has(log.project_id)) {
          latencyByProject.set(log.project_id, { latency_ms: log.latency_ms, node_count: log.node_count });
        }
      }
    }

    const projects: CompiledProject[] = list.map((item) => {
      const stats = latencyByProject.get(item.id);
      return {
        ...item,
        version: versionById.get(item.id) ?? 1,
        versions: totals.get(item.source_id) ?? 1,
        latency_ms: stats?.latency_ms ?? null,
        node_count: stats?.node_count ?? null,
      };
    });

    return NextResponse.json({ projects });
  } catch (error) {
    return jsonError(500, "projects_failed", errorMessage(error, "Could not load compiled components."));
  }
}

export async function DELETE(req: Request) {
  const profile = await requireProfile();
  if (!profile) return jsonError(401, "unauthorized", "Log in to manage compiled components.");
  const id = new URL(req.url).searchParams.get("id");
  if (!id) return jsonError(400, "missing_id", "Pass the id of the component to delete.");

  try {
    const admin = supabaseAdmin();
    const { data: deleted, error } = await admin
      .from("compiled_projects")
      .delete()
      .eq("id", id)
      .eq("user_id", profile.id)
      .select("id");
    if (error) throw new Error(error.message);
    if (!deleted || deleted.length === 0) {
      return jsonError(404, "project_not_found", "That compiled component was not found.");
    }
    return NextResponse.json({ ok: true });
  } catch (error) {
    return jsonError(500, "delete_failed", errorMessage(error, "Could not delete the component."));
  }
}
