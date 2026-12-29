"use client";

import { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { ExternalLink, FileText, Loader2 } from "lucide-react";
import { useAuth } from "@/components/AuthProvider";
import { connectorHeaders, formatWhen } from "@/lib/client";
import type { CompiledProject } from "@/lib/types";

interface DeploymentStats {
  compiles: number;
  shipped: number;
  live: number;
  avgLatencyMs: number;
}

interface NotionState {
  url?: string;
  error?: string;
  pending?: boolean;
}

function readableNotionError(code: string | undefined, message: string): string {
  if (code === "notion_token_missing" || code === "notion_parent_missing") {
    return "Add your Notion token and parent page on the Account page first.";
  }
  return message || "Could not export the Notion spec.";
}

export default function DeploymentsPage() {
  const { user, ready } = useAuth();
  const [shipped, setShipped] = useState<CompiledProject[]>([]);
  const [stats, setStats] = useState<DeploymentStats | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notion, setNotion] = useState<Record<string, NotionState>>({});

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await fetch("/api/deployments", { cache: "no-store" });
      if (res.status === 401) {
        setShipped([]);
        setStats(null);
        return;
      }
      const json = (await res.json()) as {
        shipped?: CompiledProject[];
        stats?: DeploymentStats;
        error?: { message?: string };
      };
      if (!res.ok) throw new Error(json.error?.message ?? "Could not load deployments.");
      setShipped(json.shipped ?? []);
      setStats(json.stats ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load deployments.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (ready && user) void load();
    if (ready && !user) setLoading(false);
  }, [ready, user, load]);

  const exportSpec = async (project: CompiledProject) => {
    setNotion((current) => ({ ...current, [project.id]: { pending: true } }));
    try {
      const res = await fetch("/api/export-notion", {
        method: "POST",
        headers: connectorHeaders({ "Content-Type": "application/json" }),
        body: JSON.stringify({ projectId: project.id }),
      });
      const json = (await res.json()) as { url?: string; error?: { code?: string; message?: string } };
      if (!res.ok || !json.url) {
        setNotion((current) => ({
          ...current,
          [project.id]: { error: readableNotionError(json.error?.code, json.error?.message ?? "") },
        }));
        return;
      }
      setNotion((current) => ({ ...current, [project.id]: { url: json.url } }));
    } catch {
      setNotion((current) => ({ ...current, [project.id]: { error: "Could not export the Notion spec." } }));
    }
  };

  if (!ready) {
    return (
      <div className="mx-auto max-w-5xl space-y-4">
        <div className="shimmer h-7 w-64 rounded-md" />
        <div className="shimmer h-20 w-full rounded-lg" />
        <div className="shimmer h-40 w-full rounded-lg" />
      </div>
    );
  }

  if (!user) {
    return (
      <div className="mx-auto max-w-md pt-12">
        <div className="panel p-8 text-center">
          <h1 className="text-lg font-semibold tracking-tightest text-ink">Log in to see your deployments</h1>
          <p className="mt-1.5 text-sm leading-relaxed text-muted">
            Shipped repositories and live URLs are tied to your KreativeCanvas account.
          </p>
          <Link href="/account" className="btn-primary mt-5">
            Log in or sign up
          </Link>
        </div>
      </div>
    );
  }

  const metrics: Array<{ label: string; value: number; suffix?: string }> = [
    { label: "Compiles", value: stats?.compiles ?? 0 },
    { label: "Shipped", value: stats?.shipped ?? 0 },
    { label: "Live deployments", value: stats?.live ?? 0 },
    { label: "Avg compile", value: stats?.avgLatencyMs ?? 0, suffix: "ms" },
  ];

  return (
    <div className="mx-auto max-w-5xl">
      <div className="flex flex-col gap-1 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h1 className="text-2xl font-semibold tracking-tightest text-ink">Deployments &amp; Exports</h1>
          <p className="mt-1 text-sm text-muted">
            Compiled repositories pushed to GitHub, live previews on Vercel, and Notion design specs.
          </p>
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

      <dl className="mt-6 grid grid-cols-2 border-y border-line sm:grid-cols-4">
        {metrics.map((metric, index) => (
          <div key={metric.label} className={`py-4 pr-4 ${index > 0 ? "border-l border-line pl-4" : ""}`}>
            <dt className="text-[11px] font-medium uppercase tracking-[0.08em] text-muted">{metric.label}</dt>
            <dd className="mt-1.5 font-mono text-xl font-medium tabular-nums text-ink">
              {metric.value}
              {metric.suffix && <span className="ml-0.5 text-xs text-muted">{metric.suffix}</span>}
            </dd>
          </div>
        ))}
      </dl>

      {loading ? (
        <div className="mt-6 space-y-3">
          <div className="shimmer h-20 w-full rounded-lg" />
          <div className="shimmer h-20 w-full rounded-lg" />
        </div>
      ) : shipped.length === 0 ? (
        <div className="panel mt-6 flex flex-col items-start gap-2 p-8">
          <h2 className="text-sm font-medium text-ink">Nothing shipped yet</h2>
          <p className="max-w-md text-[13px] leading-relaxed text-muted">
            Compile a frame in the Studio, then use Ship to GitHub &amp; Vercel. The repository URL and live preview
            appear here.
          </p>
          <Link href="/" className="btn-primary mt-2">
            Go to Studio
          </Link>
        </div>
      ) : (
        <div className="panel mt-6 divide-y divide-line">
          {shipped.map((project) => {
            const state = notion[project.id];
            return (
              <div key={project.id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="truncate text-sm font-medium text-ink">{project.source_name}</h2>
                    <span className="chip uppercase">{project.source_type}</span>
                    <span className="chip tabular-nums">v{project.version ?? 1}</span>
                  </div>
                  <p className="mt-1 font-mono text-[11px] tabular-nums text-muted">
                    shipped {formatWhen(project.created_at)} · {project.node_count ?? 0} nodes · {project.latency_ms ?? 0}ms
                  </p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1.5">
                    {project.github_repo_url ? (
                      <a
                        href={project.github_repo_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[12px] text-accent hover:underline underline-offset-2"
                      >
                        GitHub repository <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                      </a>
                    ) : (
                      <span className="font-mono text-[12px] text-muted">No GitHub repository</span>
                    )}
                    {project.vercel_deploy_url ? (
                      <a
                        href={project.vercel_deploy_url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 font-mono text-[12px] text-accent hover:underline underline-offset-2"
                      >
                        Live deployment <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                      </a>
                    ) : (
                      <span className="font-mono text-[12px] text-muted">No live URL</span>
                    )}
                  </div>
                </div>

                <div className="flex shrink-0 flex-col items-start gap-1.5 sm:items-end">
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => void exportSpec(project)}
                      disabled={state?.pending}
                      className="btn-secondary !px-2.5 !py-1.5 !text-[12px]"
                    >
                      {state?.pending ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" strokeWidth={1.5} />
                      ) : (
                        <FileText className="h-3.5 w-3.5" strokeWidth={1.5} />
                      )}
                      Export Notion spec
                    </button>
                    {state?.url && (
                      <a
                        href={state.url}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 text-[12px] font-medium text-accent hover:underline underline-offset-2"
                      >
                        Notion page <ExternalLink className="h-3 w-3" strokeWidth={1.5} />
                      </a>
                    )}
                  </div>
                  {state?.error && (
                    <p className="max-w-xs text-[12px] leading-snug text-red-600 sm:text-right" role="alert">
                      {state.error}
                    </p>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
