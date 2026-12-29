/** Reads a connector credential from the request header first, then from environment variables. */
export function readToken(req: Request, header: string, ...envNames: string[]): string {
  const fromHeader = req.headers.get(header);
  if (fromHeader && fromHeader.trim()) return fromHeader.trim();
  for (const name of envNames) {
    const value = process.env[name];
    if (value && value.trim()) return value.trim();
  }
  return "";
}

export const HEADERS = {
  figmaToken: "x-kc-figma-token",
  figmaTeam: "x-kc-figma-team",
  canvaToken: "x-kc-canva-token",
  githubToken: "x-kc-github-token",
  githubOwner: "x-kc-github-owner",
  vercelToken: "x-kc-vercel-token",
  vercelTeam: "x-kc-vercel-team",
  notionToken: "x-kc-notion-token",
  notionParent: "x-kc-notion-parent",
} as const;
