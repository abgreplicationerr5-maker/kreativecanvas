/** Browser-side connector token storage and request helpers. Tokens stay in this browser only. */

const STORAGE_KEYS = {
  figmaToken: "kc.figma_token",
  figmaTeam: "kc.figma_team",
  canvaToken: "kc.canva_token",
  githubToken: "kc.github_token",
  githubOwner: "kc.github_owner",
  vercelToken: "kc.vercel_token",
  vercelTeam: "kc.vercel_team",
  notionToken: "kc.notion_token",
  notionParent: "kc.notion_parent",
} as const;

export type ConnectorKey = keyof typeof STORAGE_KEYS;

const HEADER_NAMES: Record<ConnectorKey, string> = {
  figmaToken: "x-kc-figma-token",
  figmaTeam: "x-kc-figma-team",
  canvaToken: "x-kc-canva-token",
  githubToken: "x-kc-github-token",
  githubOwner: "x-kc-github-owner",
  vercelToken: "x-kc-vercel-token",
  vercelTeam: "x-kc-vercel-team",
  notionToken: "x-kc-notion-token",
  notionParent: "x-kc-notion-parent",
};

export function getConnector(key: ConnectorKey): string {
  try {
    return window.localStorage.getItem(STORAGE_KEYS[key]) ?? "";
  } catch {
    return "";
  }
}

export function setConnector(key: ConnectorKey, value: string): void {
  try {
    const clean = value.trim();
    if (clean) window.localStorage.setItem(STORAGE_KEYS[key], clean);
    else window.localStorage.removeItem(STORAGE_KEYS[key]);
  } catch {
    // storage unavailable: the value simply is not persisted
  }
}

/** Headers for every request that may reach a connector-backed route. */
export function connectorHeaders(extra?: Record<string, string>): Record<string, string> {
  const headers: Record<string, string> = { ...(extra ?? {}) };
  (Object.keys(HEADER_NAMES) as ConnectorKey[]).forEach((key) => {
    const value = getConnector(key);
    if (value) headers[HEADER_NAMES[key]] = value;
  });
  return headers;
}

export async function copyText(text: string): Promise<boolean> {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    try {
      const area = document.createElement("textarea");
      area.value = text;
      area.style.position = "fixed";
      area.style.opacity = "0";
      document.body.appendChild(area);
      area.select();
      const ok = document.execCommand("copy");
      document.body.removeChild(area);
      return ok;
    } catch {
      return false;
    }
  }
}

export function downloadText(filename: string, text: string, mime = "text/plain;charset=utf-8"): void {
  const blob = new Blob([text], { type: mime });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.appendChild(link);
  link.click();
  document.body.removeChild(link);
  window.setTimeout(() => URL.revokeObjectURL(url), 1000);
}

export function formatWhen(iso: string): string {
  try {
    return new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
  } catch {
    return iso;
  }
}
