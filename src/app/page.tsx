"use client";

import { useEffect, useState, type ReactNode } from "react";
import Link from "next/link";
import {
  Check,
  Copy,
  Download,
  ExternalLink,
  FileText,
  LayoutGrid,
  Loader2,
  Monitor,
  RefreshCw,
  Search,
  Send,
  Smartphone,
  Tablet,
} from "lucide-react";
import type { LucideIcon } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { SandboxPreview } from "@/components/SandboxPreview";
import { connectorHeaders, copyText, downloadText, getConnector, setConnector } from "@/lib/client";
import type {
  CompileLog,
  CompileOutput,
  CompiledProject,
  DesignNode,
  DesignTokens,
  FrameSummary,
  PageSummary,
  ShipResult,
  SourceExtraction,
  SourceFileSummary,
} from "@/lib/types";

type SourceTab = "figma" | "canva";
type InspectorTab = "tokens" | "ast" | "code";
type CodeTab = "tsx" | "html" | "tokens";
type DeviceKey = "desktop" | "tablet" | "mobile";

const DEVICES: Array<{ key: DeviceKey; label: string; width: number; icon: LucideIcon }> = [
  { key: "desktop", label: "Desktop", width: 1440, icon: Monitor },
  { key: "tablet", label: "Tablet", width: 768, icon: Tablet },
  { key: "mobile", label: "Mobile", width: 375, icon: Smartphone },
];

const CODE_TABS: Array<{ key: CodeTab; label: string }> = [
  { key: "tsx", label: "TSX" },
  { key: "html", label: "HTML" },
  { key: "tokens", label: "tokens.json" },
];

interface ApiErrorBody {
  error?: { code?: string; message?: string };
}
interface FigmaTeamResponse extends ApiErrorBody {
  files?: SourceFileSummary[];
}
interface FigmaFilePayload {
  key: string;
  name: string;
  lastModified: string | null;
  thumbnail: string | null;
  pages: PageSummary[];
}
interface FigmaFileResponse extends ApiErrorBody {
  file?: FigmaFilePayload;
  extraction?: SourceExtraction | null;
}
interface CanvaListResponse extends ApiErrorBody {
  designs?: SourceFileSummary[];
}
interface CanvaDesignResponse extends ApiErrorBody {
  extraction?: SourceExtraction;
}
interface CompileResponse extends ApiErrorBody {
  project?: CompiledProject;
  compile?: CompileOutput;
  log?: CompileLog;
}
type ShipResponse = ApiErrorBody & Partial<ShipResult>;
interface NotionResponse extends ApiErrorBody {
  pageId?: string;
  url?: string;
}

function errorText(json: ApiErrorBody, status: number, fallback: string): string {
  return json.error?.message ?? `${fallback} (${status})`;
}

function UnderlineTab({
  active,
  onClick,
  children,
}: {
  active: boolean;
  onClick: () => void;
  children: ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-pressed={active}
      className={`relative -mb-px border-b px-3 py-2.5 text-[13px] font-medium transition-colors ${
        active ? "border-ink text-ink" : "border-transparent text-muted hover:text-ink"
      }`}
    >
      {children}
    </button>
  );
}

function AstTree({ nodes, depth = 0 }: { nodes: DesignNode[]; depth?: number }) {
  return (
    <ul className={depth === 0 ? "space-y-1" : "mt-1 space-y-1 border-l border-line pl-3"}>
      {nodes.map((node) => (
        <li key={node.id}>
          <div className="flex items-baseline justify-between gap-2">
            <span className="min-w-0 truncate text-[12.5px] text-ink">
              <span className="mr-1.5 font-mono text-[10px] uppercase tracking-wide text-muted">{node.type}</span>
              {node.name}
            </span>
            <span className="shrink-0 font-mono text-[10.5px] tabular-nums text-muted">
              {Math.round(node.width)}×{Math.round(node.height)}
            </span>
          </div>
          {node.children.length > 0 && <AstTree nodes={node.children} depth={depth + 1} />}
        </li>
      ))}
    </ul>
  );
}

function TokenPanel({ tokens }: { tokens: DesignTokens | null }) {
  if (!tokens) {
    return <p className="text-[12.5px] text-muted">No tokens yet. Compile a frame to extract colors, type, spacing, and radii.</p>;
  }
  return (
    <div className="space-y-5">
      <div>
        <div className="label">Colors</div>
        <ul className="divide-y divide-line">
          {tokens.colors.map((color) => (
            <li key={`${color.name}-${color.value}`} className="flex items-center gap-2.5 py-1.5">
              <span className="h-3.5 w-3.5 shrink-0 rounded-sm border border-line" style={{ background: color.value }} />
              <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-ink">{color.name}</span>
              <span className="shrink-0 font-mono text-[10.5px] uppercase text-muted">{color.role}</span>
              <span className="shrink-0 font-mono text-[11px] tabular-nums text-ink">{color.value}</span>
            </li>
          ))}
        </ul>
      </div>
      <div>
        <div className="label">Typography</div>
        <p className="font-mono text-[11.5px] text-ink">{tokens.typography.fontFamily}</p>
        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          {tokens.typography.sizes.map((size) => (
            <span key={size} className="chip tabular-nums">
              {size}px
            </span>
          ))}
          {tokens.typography.weights.map((weight) => (
            <span key={weight} className="chip tabular-nums">
              w{weight}
            </span>
          ))}
        </div>
      </div>
      <div>
        <div className="label">Spacing</div>
        <p className="font-mono text-[11.5px] text-muted">base {tokens.spacing.base}px</p>
        <div className="mt-2 flex flex-wrap gap-1.5">
          {tokens.spacing.scale.map((step) => (
            <span key={step} className="chip tabular-nums">
              {step}
            </span>
          ))}
        </div>
      </div>
      <div>
        <div className="label">Radii</div>
        <div className="flex flex-wrap gap-1.5">
          {tokens.radii.length === 0 ? (
            <span className="font-mono text-[11.5px] text-muted">none</span>
          ) : (
            tokens.radii.map((radius) => (
              <span key={radius} className="chip tabular-nums">
                {radius}px
              </span>
            ))
          )}
        </div>
      </div>
    </div>
  );
}

export default function CompilerStudioPage() {
  const { user, ready: authReady } = useAuth();

  const [sourceTab, setSourceTab] = useState<SourceTab>("figma");
  const [inspectorTab, setInspectorTab] = useState<InspectorTab>("tokens");
  const [codeTab, setCodeTab] = useState<CodeTab>("tsx");
  const [deviceKey, setDeviceKey] = useState<DeviceKey>("desktop");
  const [grid, setGrid] = useState(false);

  const [figmaToken, setFigmaToken] = useState("");
  const [canvaToken, setCanvaToken] = useState("");
  const [figmaTeamId, setFigmaTeamId] = useState("");
  const [tokenNotes, setTokenNotes] = useState<{ figma?: string; canva?: string }>({});

  const [figmaUrl, setFigmaUrl] = useState("");
  const [figmaFiles, setFigmaFiles] = useState<SourceFileSummary[]>([]);
  const [figmaFile, setFigmaFile] = useState<FigmaFilePayload | null>(null);
  const [selectedFrameId, setSelectedFrameId] = useState<string | null>(null);
  const [canvaDesigns, setCanvaDesigns] = useState<SourceFileSummary[]>([]);
  const [selectedDesignId, setSelectedDesignId] = useState<string | null>(null);
  const [sourceBusy, setSourceBusy] = useState<string | null>(null);
  const [sourceError, setSourceError] = useState<string | null>(null);

  const [extraction, setExtraction] = useState<SourceExtraction | null>(null);
  const [compile, setCompile] = useState<CompileOutput | null>(null);
  const [project, setProject] = useState<CompiledProject | null>(null);
  const [compiling, setCompiling] = useState(false);
  const [compileError, setCompileError] = useState<string | null>(null);

  const [shipping, setShipping] = useState(false);
  const [shipError, setShipError] = useState<string | null>(null);
  const [shipMissingTokens, setShipMissingTokens] = useState(false);
  const [shipResult, setShipResult] = useState<ShipResult | null>(null);
  const [notionBusy, setNotionBusy] = useState(false);
  const [notionError, setNotionError] = useState<string | null>(null);
  const [notionUrl, setNotionUrl] = useState<string | null>(null);
  const [copiedCode, setCopiedCode] = useState(false);

  useEffect(() => {
    setFigmaToken(getConnector("figmaToken"));
    setCanvaToken(getConnector("canvaToken"));
    setFigmaTeamId(getConnector("figmaTeam"));
  }, []);

  const postHeaders = (): Record<string, string> => connectorHeaders({ "Content-Type": "application/json" });

  const saveToken = (key: "figmaToken" | "canvaToken" | "figmaTeam", value: string) => {
    setConnector(key, value);
    if (key === "figmaToken") {
      setFigmaToken(value.trim());
      setTokenNotes((notes) => ({ ...notes, figma: value.trim() ? "Token saved in this browser" : "Token cleared" }));
    } else if (key === "canvaToken") {
      setCanvaToken(value.trim());
      setTokenNotes((notes) => ({ ...notes, canva: value.trim() ? "Token saved in this browser" : "Token cleared" }));
    } else {
      setFigmaTeamId(value.trim());
    }
  };

  const compileExtraction = async (next: SourceExtraction) => {
    setCompiling(true);
    setCompileError(null);
    setShipResult(null);
    setShipError(null);
    setShipMissingTokens(false);
    setNotionUrl(null);
    setNotionError(null);
    setCompile(null);
    setProject(null);
    try {
      const res = await fetch("/api/compile", {
        method: "POST",
        headers: postHeaders(),
        body: JSON.stringify({ extraction: next }),
      });
      const json = (await res.json().catch(() => ({}))) as CompileResponse;
      if (res.status === 401) {
        setCompileError("Log in to compile and save components.");
        return;
      }
      if (!res.ok || !json.compile || !json.project) {
        setCompileError(errorText(json, res.status, "Compile failed"));
        return;
      }
      setCompile(json.compile);
      setProject(json.project);
      setInspectorTab("code");
      setCodeTab("tsx");
    } catch {
      setCompileError("Compile request failed. Check your connection and try again.");
    } finally {
      setCompiling(false);
    }
  };

  const handleExtraction = (next: SourceExtraction) => {
    setExtraction(next);
    void compileExtraction(next);
  };

  const loadTeamFiles = async () => {
    const teamId = figmaTeamId.trim();
    if (!teamId) return;
    setConnector("figmaTeam", teamId);
    setSourceBusy("team");
    setSourceError(null);
    try {
      const res = await fetch(`/api/sources/figma?teamId=${encodeURIComponent(teamId)}`, { headers: connectorHeaders(), cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as FigmaTeamResponse;
      if (!res.ok || !json.files) {
        setSourceError(errorText(json, res.status, "Could not load Figma team files"));
        setFigmaFiles([]);
        return;
      }
      setFigmaFiles(json.files);
      if (json.files.length === 0) setSourceError("No files found in this Figma team.");
    } catch {
      setSourceError("Could not reach the Figma connector.");
    } finally {
      setSourceBusy(null);
    }
  };

  const openFigmaFile = async (rawInput?: string) => {
    const raw = (rawInput ?? figmaUrl).trim();
    if (!raw) return;
    let decoded = raw;
    try {
      decoded = decodeURIComponent(raw);
    } catch {
      decoded = raw;
    }
    const keyMatch = decoded.match(/figma\.com\/(?:design|file|proto)\/([A-Za-z0-9]+)/);
    const nodeMatch = decoded.match(/node-id=([0-9]+)[:-]([0-9]+)/);
    const fileKey = keyMatch ? keyMatch[1] : decoded.replace(/[?#].*$/, "").trim();
    const nodeId = nodeMatch ? `${nodeMatch[1]}:${nodeMatch[2]}` : undefined;
    if (/^https?:\/\//i.test(fileKey) || !/^[A-Za-z0-9]+$/.test(fileKey)) {
      setSourceError("Paste a Figma file URL (figma.com/design/…) or a plain file key.");
      return;
    }
    setSourceBusy("file");
    setSourceError(null);
    setSelectedFrameId(nodeId ?? null);
    try {
      const query = new URLSearchParams({ fileKey });
      if (nodeId) query.set("nodeId", nodeId);
      const res = await fetch(`/api/sources/figma?${query.toString()}`, { headers: connectorHeaders(), cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as FigmaFileResponse;
      if (!res.ok || !json.file) {
        setSourceError(errorText(json, res.status, "Could not open the Figma file"));
        return;
      }
      setFigmaFile(json.file);
      setFigmaUrl(json.file.key);
      if (json.extraction) {
        setSelectedFrameId(json.extraction.sourceId.includes(":") ? json.extraction.sourceId.slice(json.extraction.sourceId.indexOf(":") + 1) : null);
        handleExtraction(json.extraction);
      }
    } catch {
      setSourceError("Could not reach the Figma connector.");
    } finally {
      setSourceBusy(null);
    }
  };

  const openFrame = async (frame: FrameSummary) => {
    if (!figmaFile) return;
    setSourceBusy(`frame-${frame.id}`);
    setSourceError(null);
    setSelectedFrameId(frame.id);
    try {
      const query = new URLSearchParams({ fileKey: figmaFile.key, nodeId: frame.id });
      const res = await fetch(`/api/sources/figma?${query.toString()}`, { headers: connectorHeaders(), cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as FigmaFileResponse;
      if (!res.ok || !json.extraction) {
        setSourceError(errorText(json, res.status, "Could not extract this frame"));
        return;
      }
      handleExtraction(json.extraction);
    } catch {
      setSourceError("Could not reach the Figma connector.");
    } finally {
      setSourceBusy(null);
    }
  };

  const loadCanvaDesigns = async () => {
    setSourceBusy("canva-list");
    setSourceError(null);
    try {
      const res = await fetch("/api/sources/canva", { headers: connectorHeaders(), cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as CanvaListResponse;
      if (!res.ok || !json.designs) {
        setSourceError(errorText(json, res.status, "Could not load Canva designs"));
        setCanvaDesigns([]);
        return;
      }
      setCanvaDesigns(json.designs);
      if (json.designs.length === 0) setSourceError("No Canva designs found for this account.");
    } catch {
      setSourceError("Could not reach the Canva connector.");
    } finally {
      setSourceBusy(null);
    }
  };

  const openCanvaDesign = async (design: SourceFileSummary) => {
    setSourceBusy(`canva-${design.id}`);
    setSourceError(null);
    setSelectedDesignId(design.id);
    try {
      const res = await fetch(`/api/sources/canva?designId=${encodeURIComponent(design.id)}`, { headers: connectorHeaders(), cache: "no-store" });
      const json = (await res.json().catch(() => ({}))) as CanvaDesignResponse;
      if (!res.ok || !json.extraction) {
        setSourceError(errorText(json, res.status, "Could not extract this Canva design"));
        return;
      }
      handleExtraction(json.extraction);
    } catch {
      setSourceError("Could not reach the Canva connector.");
    } finally {
      setSourceBusy(null);
    }
  };

  const ship = async () => {
    if (!project) return;
    setShipping(true);
    setShipError(null);
    setShipMissingTokens(false);
    setShipResult(null);
    try {
      const res = await fetch("/api/ship", {
        method: "POST",
        headers: postHeaders(),
        body: JSON.stringify({ projectId: project.id }),
      });
      const json = (await res.json().catch(() => ({}))) as ShipResponse;
      if (!res.ok || !json.repoUrl || !json.project || !json.files || !json.deploymentState) {
        setShipError(errorText(json, res.status, "Ship failed"));
        setShipMissingTokens(res.status === 412);
        return;
      }
      setShipResult({
        project: json.project,
        repoUrl: json.repoUrl,
        deployUrl: json.deployUrl ?? null,
        deploymentState: json.deploymentState,
        files: json.files,
      });
      setProject(json.project);
    } catch {
      setShipError("Ship request failed. Check your connection and try again.");
    } finally {
      setShipping(false);
    }
  };

  const exportNotion = async () => {
    if (!project) return;
    setNotionBusy(true);
    setNotionError(null);
    setNotionUrl(null);
    try {
      const res = await fetch("/api/export-notion", {
        method: "POST",
        headers: postHeaders(),
        body: JSON.stringify({ projectId: project.id }),
      });
      const json = (await res.json().catch(() => ({}))) as NotionResponse;
      if (!res.ok || !json.url) {
        setNotionError(errorText(json, res.status, "Notion export failed"));
        return;
      }
      setNotionUrl(json.url);
    } catch {
      setNotionError("Notion export request failed.");
    } finally {
      setNotionBusy(false);
    }
  };

  const device = DEVICES.find((item) => item.key === deviceKey) ?? DEVICES[0];
  const previewHtml = compile?.previewHtml ?? compile?.htmlCode ?? project?.html_code ?? null;
  const activeTokens: DesignTokens | null = compile?.tokens ?? extraction?.tokens ?? project?.design_tokens ?? null;
  const tsxText = compile?.tsxCode ?? project?.tsx_code ?? "";
  const htmlText = compile?.htmlCode ?? project?.html_code ?? "";
  const tokensText = activeTokens ? JSON.stringify(activeTokens, null, 2) : "";
  const codeText = codeTab === "tsx" ? tsxText : codeTab === "html" ? htmlText : tokensText;
  const fileBase = compile?.componentName ?? project?.source_name?.replace(/[^A-Za-z0-9]/g, "") ?? "Component";
  const codeFilename = codeTab === "tsx" ? `${fileBase}.tsx` : codeTab === "html" ? "index.html" : "tokens.json";
  const latencyMs = project?.latency_ms ?? compile?.passes.reduce((sum, pass) => sum + pass.ms, 0) ?? 0;

  const copyCurrentCode = async () => {
    if (!codeText) return;
    const ok = await copyText(codeText);
    if (ok) {
      setCopiedCode(true);
      window.setTimeout(() => setCopiedCode(false), 1600);
    }
  };

  const openPreviewWindow = () => {
    if (!previewHtml) return;
    const win = window.open("", "_blank");
    if (!win) return;
    win.document.open();
    win.document.write(previewHtml);
    win.document.close();
  };

  return (
    <div className="space-y-5">
      <header className="flex flex-col gap-2 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tightest text-ink">Compiler Studio</h1>
          <p className="mt-1 max-w-2xl text-sm text-muted">
            Connect a Figma file or Canva design, compile it into typed React and Tailwind, preview it live, then ship
            it to GitHub and Vercel.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 font-mono text-[11px] text-muted">
          <span className="chip">
            <span className={`h-1.5 w-1.5 rounded-full ${figmaToken.trim() ? "bg-emerald-500" : "bg-zinc-300"}`} />
            Figma
          </span>
          <span className="chip">
            <span className={`h-1.5 w-1.5 rounded-full ${canvaToken.trim() ? "bg-emerald-500" : "bg-zinc-300"}`} />
            Canva
          </span>
          <Link href="/account" className="text-muted underline-offset-2 hover:text-ink hover:underline">
            Connectors
          </Link>
        </div>
      </header>

      <div className="grid gap-4 xl:grid-cols-[300px_minmax(0,1fr)_340px]">
        {/* Source browser */}
        <aside className="panel flex min-w-0 flex-col self-start overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-sm font-medium text-ink">Source browser</h2>
            <span className="font-mono text-[11px] text-muted">{sourceTab === "figma" ? "Figma" : "Canva"}</span>
          </div>
          <div className="flex border-b border-line px-2">
            <UnderlineTab active={sourceTab === "figma"} onClick={() => setSourceTab("figma")}>
              Figma
            </UnderlineTab>
            <UnderlineTab
              active={sourceTab === "canva"}
              onClick={() => {
                setSourceTab("canva");
                setSourceError(null);
              }}
            >
              Canva
            </UnderlineTab>
          </div>

          <div className="space-y-4 p-4">
            {sourceTab === "figma" ? (
              <>
                <div>
                  <label className="label" htmlFor="figma-token">
                    Figma access token
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="figma-token"
                      type="password"
                      className="input font-mono text-xs"
                      value={figmaToken}
                      onChange={(event) => setFigmaToken(event.target.value)}
                      placeholder="figd_..."
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <button type="button" className="btn-secondary shrink-0 !px-2.5" onClick={() => saveToken("figmaToken", figmaToken)}>
                      Save
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">{tokenNotes.figma ?? "Stored in this browser only."}</p>
                </div>

                <div className="border-t border-line pt-3">
                  <label className="label" htmlFor="figma-team">
                    Figma team id
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="figma-team"
                      className="input font-mono text-xs"
                      value={figmaTeamId}
                      onChange={(event) => setFigmaTeamId(event.target.value)}
                      placeholder="1234567890"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className="btn-secondary shrink-0 !px-2.5"
                      onClick={() => void loadTeamFiles()}
                      disabled={sourceBusy === "team" || !figmaTeamId.trim()}
                      aria-label="Load team files"
                      title="Load team files"
                    >
                      {sourceBusy === "team" ? (
                        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                      ) : (
                        <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
                      )}
                    </button>
                  </div>
                </div>

                <div className="border-t border-line pt-3">
                  <label className="label" htmlFor="figma-url">
                    Figma file URL or key
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="figma-url"
                      className="input font-mono text-xs"
                      value={figmaUrl}
                      onChange={(event) => setFigmaUrl(event.target.value)}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          void openFigmaFile();
                        }
                      }}
                      placeholder="figma.com/design/…"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <button
                      type="button"
                      className="btn-primary shrink-0 !px-3"
                      onClick={() => void openFigmaFile()}
                      disabled={sourceBusy === "file" || !figmaUrl.trim()}
                      aria-label="Open Figma file"
                      title="Open Figma file"
                    >
                      {sourceBusy === "file" ? (
                        <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                      ) : (
                        <Search className="h-4 w-4" strokeWidth={1.5} />
                      )}
                    </button>
                  </div>
                </div>

                {figmaFiles.length > 0 && (
                  <div className="border-t border-line pt-3">
                    <div className="label">Team files</div>
                    <ul className="divide-y divide-line">
                      {figmaFiles.map((file) => (
                        <li key={file.id}>
                          <button
                            type="button"
                            className="flex w-full items-center justify-between gap-2 py-2 text-left text-[13px] text-ink transition-colors hover:text-accent"
                            onClick={() => void openFigmaFile(file.id)}
                          >
                            <span className="min-w-0 truncate">{file.name}</span>
                            <span className="shrink-0 font-mono text-[10.5px] text-muted">{file.id}</span>
                          </button>
                        </li>
                      ))}
                    </ul>
                  </div>
                )}

                {figmaFile && (
                  <div className="border-t border-line pt-3">
                    <div className="flex items-baseline justify-between gap-2">
                      <span className="min-w-0 truncate text-[13px] font-medium text-ink">{figmaFile.name}</span>
                      <span className="chip shrink-0">{figmaFile.key}</span>
                    </div>
                    {figmaFile.pages.map((page) => (
                      <div key={page.id} className="mt-3">
                        <div className="label mb-1">{page.name}</div>
                        {page.frames.length === 0 ? (
                          <p className="text-[12px] text-muted">No top-level frames on this page.</p>
                        ) : (
                          <ul className="space-y-1">
                            {page.frames.map((frame) => {
                              const selected = selectedFrameId === frame.id;
                              return (
                                <li key={frame.id}>
                                  <button
                                    type="button"
                                    onClick={() => void openFrame(frame)}
                                    disabled={sourceBusy === `frame-${frame.id}`}
                                    className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${
                                      selected
                                        ? "border-ink bg-paper text-ink"
                                        : "border-line text-muted hover:border-zinc-300 hover:text-ink"
                                    }`}
                                  >
                                    <span className="min-w-0 truncate">{frame.name}</span>
                                    <span className="flex shrink-0 items-center gap-1.5 font-mono text-[10.5px] tabular-nums">
                                      {sourceBusy === `frame-${frame.id}` && (
                                        <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
                                      )}
                                      {Math.round(frame.width)}×{Math.round(frame.height)}
                                    </span>
                                  </button>
                                </li>
                              );
                            })}
                          </ul>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </>
            ) : (
              <>
                <div>
                  <label className="label" htmlFor="canva-token">
                    Canva access token
                  </label>
                  <div className="flex gap-1.5">
                    <input
                      id="canva-token"
                      type="password"
                      className="input font-mono text-xs"
                      value={canvaToken}
                      onChange={(event) => setCanvaToken(event.target.value)}
                      placeholder="Canva OAuth token"
                      autoComplete="off"
                      spellCheck={false}
                    />
                    <button type="button" className="btn-secondary shrink-0 !px-2.5" onClick={() => saveToken("canvaToken", canvaToken)}>
                      Save
                    </button>
                  </div>
                  <p className="mt-1 text-[11px] text-muted">{tokenNotes.canva ?? "Stored in this browser only."}</p>
                </div>

                <button
                  type="button"
                  className="btn-secondary w-full"
                  onClick={() => void loadCanvaDesigns()}
                  disabled={sourceBusy === "canva-list" || !canvaToken.trim()}
                >
                  {sourceBusy === "canva-list" ? (
                    <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
                  ) : (
                    <RefreshCw className="h-4 w-4" strokeWidth={1.5} />
                  )}
                  Load designs
                </button>

                {canvaDesigns.length > 0 && (
                  <div className="border-t border-line pt-3">
                    <div className="label">Designs</div>
                    <ul className="space-y-1">
                      {canvaDesigns.map((design) => {
                        const selected = selectedDesignId === design.id;
                        return (
                          <li key={design.id}>
                            <button
                              type="button"
                              onClick={() => void openCanvaDesign(design)}
                              disabled={sourceBusy === `canva-${design.id}`}
                              className={`flex w-full items-center justify-between gap-2 rounded-md border px-2.5 py-1.5 text-left text-[12.5px] transition-colors ${
                                selected
                                  ? "border-ink bg-paper text-ink"
                                  : "border-line text-muted hover:border-zinc-300 hover:text-ink"
                              }`}
                            >
                              <span className="min-w-0 truncate">{design.name}</span>
                              <span className="flex shrink-0 items-center gap-1.5 font-mono text-[10.5px] tabular-nums">
                                {sourceBusy === `canva-${design.id}` ? (
                                  <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} />
                                ) : (
                                  design.pages !== undefined && <span>{design.pages}p</span>
                                )}
                              </span>
                            </button>
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}
              </>
            )}

            {sourceError && (
              <p className="border-t border-line pt-3 text-[12px] leading-relaxed text-red-600" role="alert">
                {sourceError}
              </p>
            )}
          </div>
        </aside>

        {/* Live preview stage */}
        <section className="flex min-w-0 flex-col gap-3">
          {authReady && !user && (
            <div className="panel flex flex-col gap-2 p-4 sm:flex-row sm:items-center sm:justify-between">
              <p className="text-[13px] text-muted">Log in to compile frames and save them to your library.</p>
              <Link href="/account" className="btn-primary self-start">
                Log in
              </Link>
            </div>
          )}

          <div className="panel overflow-hidden">
            <div className="flex flex-wrap items-center justify-between gap-2 border-b border-line px-3 py-2">
              <div className="flex items-center gap-1">
                {DEVICES.map(({ key, label, width, icon: Icon }) => {
                  const active = deviceKey === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      onClick={() => setDeviceKey(key)}
                      aria-pressed={active}
                      title={`${label} ${width}px`}
                      className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[12px] font-medium transition-colors ${
                        active ? "bg-ink text-white" : "text-muted hover:bg-paper hover:text-ink"
                      }`}
                    >
                      <Icon className="h-3.5 w-3.5" strokeWidth={1.5} />
                      <span className="hidden sm:inline">{label}</span>
                      <span className="font-mono text-[10.5px] tabular-nums opacity-70">{width}</span>
                    </button>
                  );
                })}
                <span className="mx-1 h-4 w-px bg-line" />
                <button
                  type="button"
                  onClick={() => setGrid((value) => !value)}
                  aria-pressed={grid}
                  className={`inline-flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[12px] font-medium transition-colors ${
                    grid ? "bg-ink text-white" : "text-muted hover:bg-paper hover:text-ink"
                  }`}
                >
                  <LayoutGrid className="h-3.5 w-3.5" strokeWidth={1.5} />
                  Grid
                </button>
              </div>
              <div className="flex items-center gap-2 font-mono text-[11px] tabular-nums text-muted">
                <span>{device.width}px</span>
                <span className="text-zinc-300">/</span>
                {compiling ? (
                  <span className="inline-flex items-center gap-1.5">
                    <Loader2 className="h-3 w-3 animate-spin" strokeWidth={1.5} /> compiling
                  </span>
                ) : (
                  <span>{compile ? `${compile.stats.nodeCount} nodes · ${latencyMs}ms` : "idle"}</span>
                )}
              </div>
            </div>
            <div className="bg-paper/60 p-3">
              <SandboxPreview html={previewHtml} width={device.width} grid={grid} title={compile ? compile.componentName : "Compiled preview"} />
            </div>
          </div>

          {compileError && (
            <p className="text-[12.5px] text-red-600" role="alert">
              {compileError}{" "}
              {compileError.toLowerCase().includes("log in") && (
                <Link href="/account" className="font-medium text-accent hover:underline">
                  Go to Account
                </Link>
              )}
            </p>
          )}

          {extraction && extraction.warnings.length > 0 && (
            <ul className="space-y-0.5">
              {extraction.warnings.slice(0, 3).map((warning) => (
                <li key={warning} className="font-mono text-[11.5px] text-muted">
                  note · {warning}
                </li>
              ))}
            </ul>
          )}
        </section>

        {/* Inspector */}
        <aside className="panel flex min-w-0 flex-col self-start overflow-hidden">
          <div className="flex items-center justify-between border-b border-line px-4 py-3">
            <h2 className="text-sm font-medium text-ink">Inspector</h2>
            <span className="font-mono text-[11px] text-muted">
              {inspectorTab === "tokens" ? "tokens.json" : inspectorTab === "ast" ? "AST" : "output"}
            </span>
          </div>
          <div className="flex border-b border-line px-2">
            <UnderlineTab active={inspectorTab === "tokens"} onClick={() => setInspectorTab("tokens")}>
              Tokens
            </UnderlineTab>
            <UnderlineTab active={inspectorTab === "ast"} onClick={() => setInspectorTab("ast")}>
              AST
            </UnderlineTab>
            <UnderlineTab active={inspectorTab === "code"} onClick={() => setInspectorTab("code")}>
              Code
            </UnderlineTab>
          </div>
          <div className="min-h-[420px] p-4">
            {inspectorTab === "tokens" && <TokenPanel tokens={activeTokens} />}

            {inspectorTab === "ast" && (
              <div>
                {extraction && extraction.nodes.length > 0 ? (
                  <>
                    <div className="mb-3 flex flex-wrap items-center gap-1.5 font-mono text-[11px] text-muted">
                      <span className="chip">{extraction.sourceType}</span>
                      <span className="chip tabular-nums">
                        {Math.round(extraction.width)}×{Math.round(extraction.height)}
                      </span>
                      <span className="chip tabular-nums">{extraction.stats.nodeCount} nodes</span>
                    </div>
                    <AstTree nodes={extraction.nodes} />
                  </>
                ) : (
                  <p className="text-[12.5px] text-muted">No design tree yet. Load a Figma frame or Canva design to inspect its nodes.</p>
                )}
              </div>
            )}

            {inspectorTab === "code" && (
              <div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex gap-1">
                    {CODE_TABS.map((tab) => (
                      <button
                        key={tab.key}
                        type="button"
                        onClick={() => setCodeTab(tab.key)}
                        className={`rounded-md px-2 py-1 font-mono text-[11px] transition-colors ${
                          codeTab === tab.key ? "bg-ink text-white" : "text-muted hover:bg-paper hover:text-ink"
                        }`}
                      >
                        {tab.label}
                      </button>
                    ))}
                  </div>
                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      className="btn-ghost !px-2 !py-1"
                      onClick={() => void copyCurrentCode()}
                      disabled={!codeText}
                      aria-label="Copy code"
                    >
                      {copiedCode ? (
                        <Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={1.5} />
                      ) : (
                        <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                      )}
                      {copiedCode ? "Copied" : "Copy"}
                    </button>
                    <button
                      type="button"
                      className="btn-ghost !px-2 !py-1"
                      onClick={() => downloadText(codeFilename, codeText)}
                      disabled={!codeText}
                      aria-label="Download code"
                    >
                      <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                      Download
                    </button>
                  </div>
                </div>
                <pre className="code-block mt-2 max-h-[420px] whitespace-pre">{codeText || "// Compile a frame to generate code."}</pre>
                {compile && compile.passes.length > 0 && (
                  <p className="mt-2 font-mono text-[10.5px] tabular-nums text-muted">
                    {compile.passes.map((pass) => `${pass.name} ${pass.ms}ms`).join(" · ")}
                  </p>
                )}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Generated code & deploy drawer */}
      <section className="panel overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line px-4 py-3">
          <div>
            <h2 className="text-sm font-medium text-ink">Generated code &amp; deploy</h2>
            <p className="mt-0.5 text-[12px] text-muted">
              {project
                ? `${project.source_name} · saved to your library`
                : "Compile a frame to enable shipping and exports."}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            {project && (
              <span className="chip tabular-nums">
                <Check className="h-3 w-3" strokeWidth={1.5} />
                v{project.version ?? 1}/{project.versions ?? 1}
              </span>
            )}
            <button type="button" className="btn-ghost" disabled={!previewHtml} onClick={openPreviewWindow}>
              <ExternalLink className="h-3.5 w-3.5" strokeWidth={1.5} />
              Open preview
            </button>
            <button type="button" className="btn-secondary" disabled={!project || notionBusy} onClick={() => void exportNotion()}>
              {notionBusy ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
              ) : (
                <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
              )}
              Export Notion spec
            </button>
            <button type="button" className="btn-primary" disabled={!project || shipping} onClick={() => void ship()}>
              {shipping ? (
                <Loader2 className="h-4 w-4 animate-spin" strokeWidth={1.5} />
              ) : (
                <Send className="h-3.5 w-3.5" strokeWidth={1.5} />
              )}
              Ship to GitHub &amp; Vercel
            </button>
          </div>
        </div>

        <div className="space-y-3 px-4 py-4">
          {!project && !shipResult && !shipError && (
            <p className="text-[12.5px] leading-relaxed text-muted">
              No compiled project yet. Load a Figma frame or Canva design from the source browser; KreativeCanvas
              compiles it, saves it to your library, and unlocks one-click shipping.
            </p>
          )}

          {shipError && (
            <div className="rounded-lg border border-line bg-paper px-3.5 py-3">
              <p className="text-[12.5px] text-red-600" role="alert">
                {shipError}
              </p>
              {shipMissingTokens && (
                <Link href="/account" className="mt-1 inline-block text-[12.5px] font-medium text-accent hover:underline">
                  Add GitHub and Vercel tokens on the Account page
                </Link>
              )}
            </div>
          )}

          {shipResult && (
            <div className="space-y-1.5 text-[12.5px]">
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="label !mb-0">GitHub</span>
                <a
                  className="break-all font-mono text-[12px] text-accent hover:underline"
                  href={shipResult.repoUrl}
                  target="_blank"
                  rel="noreferrer"
                >
                  {shipResult.repoUrl}
                </a>
              </div>
              <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                <span className="label !mb-0">Vercel</span>
                {shipResult.deployUrl ? (
                  <a
                    className="break-all font-mono text-[12px] text-accent hover:underline"
                    href={shipResult.deployUrl}
                    target="_blank"
                    rel="noreferrer"
                  >
                    {shipResult.deployUrl}
                  </a>
                ) : (
                  <span className="text-red-600">No live URL returned</span>
                )}
                <span className="chip">{shipResult.deploymentState}</span>
              </div>
              <p className="font-mono text-[11px] text-muted">files · {shipResult.files.join(" · ")}</p>
            </div>
          )}

          {notionUrl && (
            <div className="text-[12.5px]">
              <span className="label mr-2 inline !mb-0">Notion</span>
              <a className="break-all font-mono text-[12px] text-accent hover:underline" href={notionUrl} target="_blank" rel="noreferrer">
                {notionUrl}
              </a>
            </div>
          )}

          {notionError && (
            <p className="text-[12.5px] text-red-600" role="alert">
              {notionError}{" "}
              <Link href="/account" className="font-medium text-accent hover:underline">
                Add a Notion token and parent page on Account
              </Link>
            </p>
          )}
        </div>
      </section>
    </div>
  );
}
