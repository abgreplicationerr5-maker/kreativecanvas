import { NextResponse } from "next/server";
import { requireProfile } from "@/lib/auth";
import { errorMessage, jsonError, readJson } from "@/lib/http";
import { ShipError, shipProject } from "@/lib/ship";
import { supabaseAdmin } from "@/lib/supabase";
import { HEADERS, readToken } from "@/lib/tokens";
import type { CompiledProject } from "@/lib/types";

export const maxDuration = 60;

export async function POST(req: Request) {
  const profile = await requireProfile();
  if (!profile) return jsonError(401, "unauthorized", "Log in to ship components.");

  const body = await readJson<{ projectId?: string; repoName?: string }>(req);
  const projectId = (body?.projectId ?? "").trim();
  if (!projectId) return jsonError(400, "missing_project", "Pass a compiled project id to ship.");

  const githubToken = readToken(req, HEADERS.githubToken, "GITHUB_TOKEN");
  const vercelToken = readToken(req, HEADERS.vercelToken, "VERCEL_TOKEN");
  if (!githubToken) return jsonError(412, "github_token_missing", "Add a GitHub token on the Account page to ship.");
  if (!vercelToken) return jsonError(412, "vercel_token_missing", "Add a Vercel token on the Account page to ship.");
  const owner = readToken(req, HEADERS.githubOwner, "GITHUB_OWNER");
  const team = readToken(req, HEADERS.vercelTeam, "VERCEL_TEAM_ID");

  const { data: project, error: loadError } = await supabaseAdmin()
    .from("compiled_projects")
    .select("*")
    .eq("id", projectId)
    .eq("user_id", profile.id)
    .maybeSingle();
  if (loadError) return jsonError(500, "load_failed", loadError.message);
  if (!project) return jsonError(404, "project_not_found", "That compiled project does not exist.");

  try {
    const result = await shipProject({
      project: project as CompiledProject,
      githubToken,
      githubOwner: owner || undefined,
      repoName: body?.repoName,
      vercelToken,
      vercelTeamId: team || undefined,
    });
    return NextResponse.json(result);
  } catch (error) {
    if (error instanceof ShipError) return jsonError(error.status, error.code, error.message);
    return jsonError(502, "ship_failed", errorMessage(error, "Could not ship the project."));
  }
}
