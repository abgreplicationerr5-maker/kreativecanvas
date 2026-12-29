import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { errorMessage, jsonError, readJson } from "@/lib/http";
import { compileDesign } from "@/lib/compiler";
import { supabaseAdmin } from "@/lib/supabase";
import type { CompileLog, CompiledProject, SourceExtraction } from "@/lib/types";

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function isExtraction(value: unknown): value is SourceExtraction {
  const rec = asRecord(value);
  if (!rec) return false;
  if (rec.sourceType !== "figma" && rec.sourceType !== "canva") return false;
  if (typeof rec.sourceId !== "string" || !rec.sourceId.trim()) return false;
  if (typeof rec.sourceName !== "string" || !rec.sourceName.trim()) return false;
  if (!Array.isArray(rec.nodes) || rec.nodes.length === 0) return false;
  return true;
}

export async function POST(req: Request) {
  const profile = await requireProfile();
  if (!profile) return jsonError(401, "unauthorized", "Log in to compile and save components.");

  const body = await readJson<{ extraction?: unknown }>(req);
  const extraction = body?.extraction;
  if (!isExtraction(extraction)) {
    return jsonError(400, "invalid_extraction", "Send an extracted design with sourceType, sourceId, sourceName and nodes.");
  }

  try {
    const started = Date.now();
    const compile = compileDesign(extraction);
    const latency = Math.max(1, Date.now() - started);

    const admin = supabaseAdmin();
    const { data: projectRow, error: insertError } = await admin
      .from("compiled_projects")
      .insert({
        user_id: profile.id,
        source_type: extraction.sourceType,
        source_id: extraction.sourceId,
        source_name: extraction.sourceName,
        design_tokens: compile.tokens,
        tsx_code: compile.tsxCode,
        html_code: compile.htmlCode,
      })
      .select("*")
      .single();
    if (insertError || !projectRow) {
      throw new Error(insertError?.message ?? "Could not save the compiled project.");
    }
    const row = projectRow as CompiledProject;

    const { data: logRow, error: logError } = await admin
      .from("compile_logs")
      .insert({
        project_id: row.id,
        latency_ms: latency,
        node_count: compile.stats.nodeCount,
        status: "success",
      })
      .select("*")
      .single();
    if (logError || !logRow) {
      throw new Error(logError?.message ?? "Could not write the compile log.");
    }

    const { count, error: countError } = await admin
      .from("compiled_projects")
      .select("id", { count: "exact", head: true })
      .eq("user_id", profile.id)
      .eq("source_id", extraction.sourceId);
    if (countError) throw new Error(countError.message);
    const versions = Math.max(1, count ?? 1);

    const project: CompiledProject = {
      ...row,
      version: versions,
      versions,
      latency_ms: latency,
      node_count: compile.stats.nodeCount,
    };

    return NextResponse.json({ project, compile, log: logRow as CompileLog });
  } catch (error) {
    return jsonError(500, "compile_failed", errorMessage(error, "Could not compile this design."));
  }
}
