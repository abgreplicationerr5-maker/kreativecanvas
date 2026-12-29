import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { errorMessage, jsonError, readJson } from "@/lib/http";
import { createNotionSpec } from "@/lib/notion";
import { componentNameFromSource } from "@/lib/ship";
import { supabaseAdmin } from "@/lib/supabase";
import { HEADERS, readToken } from "@/lib/tokens";
import type { CompiledProject } from "@/lib/types";

export async function POST(req: Request) {
  const profile = await requireProfile();
  if (!profile) return jsonError(401, "unauthorized", "Log in to export design specs.");

  const body = await readJson<{ projectId?: string; parentPageId?: string }>(req);
  const projectId = (body?.projectId ?? "").trim();
  if (!projectId) return jsonError(400, "missing_project", "Pass a compiled project id to export.");

  const token = readToken(req, HEADERS.notionToken, "NOTION_TOKEN");
  const parent = (body?.parentPageId ?? "").trim() || readToken(req, HEADERS.notionParent, "NOTION_PARENT_PAGE_ID");
  if (!token) return jsonError(412, "notion_token_missing", "Add a Notion integration token on the Account page.");
  if (!parent) return jsonError(412, "notion_parent_missing", "Add a Notion parent page id on the Account page.");

  const { data: project, error } = await supabaseAdmin()
    .from("compiled_projects")
    .select("*")
    .eq("id", projectId)
    .eq("user_id", profile.id)
    .maybeSingle();
  if (error) return jsonError(500, "load_failed", error.message);
  if (!project) return jsonError(404, "project_not_found", "That compiled project does not exist.");

  const compiled = project as CompiledProject;
  try {
    const result = await createNotionSpec({
      token,
      parentPageId: parent,
      project: compiled,
      componentName: componentNameFromSource(compiled.source_name),
    });
    return NextResponse.json(result);
  } catch (err) {
    return jsonError(502, "notion_export_failed", errorMessage(err, "Could not export the design spec to Notion."));
  }
}
