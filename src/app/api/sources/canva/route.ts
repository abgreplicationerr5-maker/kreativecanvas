import { NextResponse } from "next/server";
import { ConnectorError, canvaGetDesign, canvaListDesigns } from "@/lib/connectors";
import { errorMessage, jsonError } from "@/lib/http";
import { HEADERS, readToken } from "@/lib/tokens";

export const dynamic = "force-dynamic";
export const maxDuration = 30;

export async function GET(req: Request) {
  const token = readToken(req, HEADERS.canvaToken, "CANVA_ACCESS_TOKEN");
  if (!token) return jsonError(412, "canva_token_missing", "Add a Canva access token to load designs.");

  const url = new URL(req.url);
  const designId = (url.searchParams.get("designId") ?? "").trim();

  try {
    if (designId) {
      const result = await canvaGetDesign(token, designId);
      return NextResponse.json({ extraction: result.extraction });
    }
    const designs = await canvaListDesigns(token);
    return NextResponse.json({ designs });
  } catch (error) {
    if (error instanceof ConnectorError) return jsonError(error.status, error.code, error.message);
    return jsonError(502, "canva_error", errorMessage(error, "Could not reach Canva."));
  }
}
