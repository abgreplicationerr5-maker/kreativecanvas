"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Check, Copy, Download, Eye, History, Loader2, Trash2, X } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { copyText, downloadText, formatWhen } from "@/lib/client";
import type { CompiledProject } from "@/lib/types";

function componentName(sourceName: string): string {
  const words = sourceName.replace(/[^a-zA-Z0-9]+/g, " ").trim().split(/\s+/);
  const joined = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("");
  if (!joined) return "Component";
  return /^[0-9]/.test(joined) ? `Frame${joined}` : joined.slice(0, 40);
}

interface Group {
  key: string;
  items: CompiledProject[];
}

interface PreviewState {
  name: string;
  version: number;
  html: string;
}

export default function LibraryPage() {
  const { user, ready } = useAuth();
  const [projects, setProjects] = useState<CompiledProject[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [preview, setPreview] = useState<PreviewState | null>(null);
  const [historyKey, setHistoryKey] = useState<string | null>(null);
  const [selected, setSelected] = useState<Record<string, string>>({});
  const [deletingId, setDeletingId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/projects", { cache: "no-store" });
      if (res.status === 401) {
        setProjects([]);
        return;
      }
      const json = (await res.json()) as { projects?: CompiledProject[]; error?: { message?: string } };
      if (!res.ok) throw new Error(json.error?.message ?? "Could not load the library.");
      setProjects(json.projects ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load the library.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready && user) void load();
    if (ready && !user) setLoading(false);
  }, [ready, user, load]);

  const groups = useMemo<Group[]>(() => {
    const sorted = [...projects].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
    const map = new Map<string, CompiledProject[]>();
    for (const project of sorted) {
      const key = `${project.source_type}:${project.source_id}`;
      const list = map.get(key);
      if (list) list.push(project);
      else map.set(key, [project]);
    }
    return Array.from(map.entries()).map(([key, items]) => ({ key, items }));
  }, [projects]);

  const avgLatency = useMemo(() => {
    if (projects.length === 0) return 0;
    const total = projects.reduce((sum, item) => sum + (item.latency_ms ?? 0), 0);
    return Math.round(total / projects.length);
  }, [projects]);

  const remove = async (project: CompiledProject) => {
    if (!window.confirm(`Delete "${project.source_name}" version ${project.version ?? 1}? This cannot be undone.`)) return;
    setDeletingId(project.id);
    try {
      const res = await fetch(`/api/projects?id=${encodeURIComponent(project.id)}`, { method: "DELETE" });
      if (!res.ok) throw new Error("delete failed");
      setProjects((current) => current.filter((item) => item.id !== project.id));
    } catch {
      setError("Could not delete the component. Please try again.");
    } finally {
      setDeletingId(null);
    }
  };

  const copyTsx = async (project: CompiledProject) => {
    const ok = await copyText(project.tsx_code);
    if (ok) {
      setCopiedId(project.id);
      window.setTimeout(() => setCopiedId((current) => (current === project.id ? null : current)), 1600);
    }
  };

  if (!ready) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="shimmer h-7 w-56 rounded-md" />
        <div className="shimmer h-24 w-full rounded-lg" />
        <div className="grid gap-4 md:grid-cols-2">
          <div className="shimmer h-72 rounded-lg" />
          <div className="shimmer h-72 rounded-lg" />
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md pt-12">
        <div className="panel p-8 text-center">
          <h1 className="text-lg font-semibold tracking-tightest text-ink">Log in to open your component library</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            Compiled components are saved to your KreativeCanvas account.
          </p>
          <Link href="/account" className="btn-primary mt-5">
            Log in or sign up
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tightest text-ink">Component Library</h1>
          <p className="mt-1 text-sm text-muted">Saved compiler output with live previews, versions, and one-click export.</p>
        </div>
        <Link href="/" className="btn-secondary self-start">
          Open Compiler Studio
        </Link>
      </div>

      {error && (
        <p className="mt-4 text-[13px] text-red-600" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <div className="mt-6 grid gap-4 md:grid-cols-2">
          <div className="shimmer h-72 rounded-lg" />
          <div className="shimmer h-72 rounded-lg" />
        </div>
      ) : groups.length === 0 ? (
        <div className="panel mt-6 flex flex-col items-start gap-2 p-8">
          <h2 className="text-sm font-medium text-ink">No compiled components yet</h2>
          <p className="max-w-md text-[13px] leading-relaxed text-muted">
            Open the Compiler Studio, load a Figma frame or Canva design, and run a compile. Every compile lands here
            automatically.
          </p>
          <Link href="/" className="btn-primary mt-2">
            Go to Studio
          </Link>
        </div>
      ) : (
        <>
          <dl className="mt-6 grid grid-cols-3 border-y border-line">
            <div className="py-4 pr-4">
              <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">Components</dt>
              <dd className="mt-1.5 font-mono text-xl font-medium tabular-nums text-ink">{groups.length}</dd>
            </div>
            <div className="border-l border-line py-4 pl-4 pr-4">
              <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">Versions</dt>
              <dd className="mt-1.5 font-mono text-xl font-medium tabular-nums text-ink">{projects.length}</dd>
            </div>
            <div className="border-l border-line py-4 pl-4">
              <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">Avg compile</dt>
              <dd className="mt-1.5 font-mono text-xl font-medium tabular-nums text-ink">
                {avgLatency}
                <span className="ml-0.5 text-xs text-muted">ms</span>
              </dd>
            </div>
          </dl>

          <div className="mt-6 grid gap-4 lg:grid-cols-2">
            {groups.map((group) => {
              const latest = group.items[0];
              const active = group.items.find((item) => item.id === selected[group.key]) ?? latest;
              const sortedVersions = [...group.items].sort((a, b) => (a.created_at < b.created_at ? 1 : -1));
              const baseName = componentName(active.source_name);
              const showHistory = historyKey === group.key;
              return (
                <article key={group.key} className="panel flex flex-col overflow-hidden">
                  <div className="relative h-[190px] w-full border-b border-line bg-white">
                    <iframe
                      title={`${active.source_name} preview`}
                      srcDoc={active.html_code}
                      sandbox="allow-scripts allow-same-origin"
                      className="pointer-events-none h-full w-full border-0 bg-white"
                    />
                  </div>

                  <div className="flex flex-1 flex-col gap-3 p-4">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <h2 className="truncate text-sm font-medium text-ink">{active.source_name}</h2>
                        <p className="mt-0.5 font-mono text-[11px] tabular-nums text-muted">
                          {active.node_count ?? 0} nodes · {active.latency_ms ?? 0}ms · {formatWhen(active.created_at)}
                        </p>
                      </div>
                      <div className="flex shrink-0 items-center gap-1.5">
                        <span className="chip uppercase">{active.source_type}</span>
                        <span className="chip tabular-nums">
                          v{active.version ?? 1} / {active.versions ?? group.items.length}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setPreview({ name: active.source_name, version: active.version ?? 1, html: active.html_code })}
                        className="btn-secondary !px-2.5 !py-1.5 !text-[12px]"
                      >
                        <Eye className="h-3.5 w-3.5" strokeWidth={1.5} />
                        Preview
                      </button>
                      <button
                        type="button"
                        onClick={() => void copyTsx(active)}
                        className="btn-secondary !px-2.5 !py-1.5 !text-[12px]"
                      >
                        {copiedId === active.id ? (
                          <Check className="h-3.5 w-3.5 text-emerald-600" strokeWidth={1.75} />
                        ) : (
                          <Copy className="h-3.5 w-3.5" strokeWidth={1.5} />
                        )}
                        {copiedId === active.id ? "Copied" : "Copy TSX"}
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadText(`${baseName}.tsx`, active.tsx_code, "text/plain;charset=utf-8")}
                        className="btn-ghost"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                        TSX
                      </button>
                      <button
                        type="button"
                        onClick={() => downloadText("index.html", active.html_code, "text/html;charset=utf-8")}
                        className="btn-ghost"
                      >
                        <Download className="h-3.5 w-3.5" strokeWidth={1.5} />
                        HTML
                      </button>
                      {group.items.length > 1 && (
                        <button
                          type="button"
                          onClick={() => setHistoryKey(showHistory ? null : group.key)}
                          className="btn-ghost"
                          aria-expanded={showHistory}
                        >
                          <History className="h-3.5 w-3.5" strokeWidth={1.5} />
                          History
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => void remove(active)}
                        disabled={deletingId === active.id}
                        className="btn-danger ml-auto"
                      >
                        {deletingId === active.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" strokeWidth={1.5} />
                        )}
                        Delete
                      </button>
                    </div>

                    {showHistory && (
                      <ul className="divide-y divide-line border-t border-line">
                        {sortedVersions.map((item) => (
                          <li key={item.id} className="flex items-center justify-between gap-3 py-2">
                            <span className="font-mono text-[11px] tabular-nums text-muted">
                              <span className="text-ink">v{item.version ?? 1}</span> · {formatWhen(item.created_at)} ·{" "}
                              {item.node_count ?? 0} nodes · {item.latency_ms ?? 0}ms
                            </span>
                            <button
                              type="button"
                              onClick={() => setSelected((current) => ({ ...current, [group.key]: item.id }))}
                              disabled={item.id === active.id}
                              className="btn-ghost shrink-0"
                            >
                              {item.id === active.id ? "Viewing" : "View"}
                            </button>
                          </li>
                        ))}
                      </ul>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        </>
      )}

      {preview && (
        <div className="fixed inset-0 z-[80] flex items-center justify-center bg-ink/40 p-4" role="dialog" aria-modal="true">
          <div className="flex h-[88vh] w-full max-w-6xl flex-col overflow-hidden rounded-lg border border-line bg-white">
            <div className="flex items-center justify-between gap-3 border-b border-line px-4 py-3">
              <div className="flex min-w-0 items-center gap-2">
                <h2 className="truncate text-sm font-medium text-ink">{preview.name}</h2>
                <span className="chip tabular-nums">v{preview.version}</span>
              </div>
              <button
                type="button"
                onClick={() => setPreview(null)}
                className="rounded-md p-1.5 text-muted transition-colors hover:bg-paper hover:text-ink"
                aria-label="Close preview"
              >
                <X className="h-4 w-4" strokeWidth={1.5} />
              </button>
            </div>
            <iframe
              title={`${preview.name} full preview`}
              srcDoc={preview.html}
              sandbox="allow-scripts allow-same-origin"
              className="min-h-0 flex-1 border-0 bg-white"
            />
          </div>
        </div>
      )}
    </div>
  );
}
