import { NextResponse } from "next/server";
import { ConnectorError, figmaGetFile, figmaListTeamFiles } from "@/lib/connectors";
import { errorMessage, jsonError } from "@/lib/http";
import { HEADERS, readToken } from "@/lib/tokens";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const token = readToken(req, HEADERS.figmaToken, "FIGMA_ACCESS_TOKEN");
  if (!token) return jsonError(412, "figma_token_missing", "Add a Figma access token to load files.");

  const url = new URL(req.url);
  const fileKey = (url.searchParams.get("fileKey") ?? "").trim();
  const nodeId = (url.searchParams.get("nodeId") ?? "").trim();
  const teamId = (url.searchParams.get("teamId") ?? "").trim();

  try {
    if (fileKey) {
      const result = await figmaGetFile(token, fileKey, nodeId || undefined);
      return NextResponse.json(result);
    }
    if (teamId) {
      const files = await figmaListTeamFiles(token, teamId);
      return NextResponse.json({ files });
    }
    return jsonError(400, "figma_query_missing", "Pass a Figma file key or URL, or a team id.");
  } catch (error) {
    if (error instanceof ConnectorError) return jsonError(error.status, error.code, error.message);
    return jsonError(502, "figma_error", errorMessage(error, "Could not reach Figma."));
  }
}
