import { supabaseAdmin } from "./supabase";
import type { CompiledProject, ShipResult } from "./types";

export class ShipError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ShipError";
    this.status = status;
    this.code = code;
  }
}

export interface ShipFile {
  path: string;
  content: string;
}

interface GitHubRepoResponse {
  id: number;
  html_url: string;
  full_name?: string;
}

interface GitHubUserResponse {
  login: string;
}

interface GitHubTreeResponse {
  sha: string;
}

interface GitHubCommitResponse {
  sha: string;
}

interface GitHubRefResponse {
  ref: string;
}

interface VercelProjectResponse {
  id?: string;
  name?: string;
}

interface VercelDeploymentResponse {
  id: string;
  url?: string;
  readyState?: string;
  status?: string;
}

interface ApiResult<T> {
  ok: boolean;
  status: number;
  data: T | null;
  message: string;
  code?: string;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export function slugify(input: string): string {
  const slug = input
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .replace(/-{2,}/g, "-")
    .slice(0, 32)
    .replace(/-+$/g, "");
  return slug || "frame";
}

export function componentNameFromSource(sourceName: string): string {
  const words = sourceName
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  let name = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("");
  if (!name) name = "Frame";
  if (/^[0-9]/.test(name)) name = `Frame${name}`;
  return name.slice(0, 40);
}

export function buildShipFiles(project: CompiledProject): ShipFile[] {
  const componentName = componentNameFromSource(project.source_name);
  const links: string[] = [];
  if (project.vercel_deploy_url) links.push(`- Live preview: ${project.vercel_deploy_url}`);
  if (project.github_repo_url) links.push(`- Repository: ${project.github_repo_url}`);
  const linkSection = links.length > 0 ? links.join("\n") : "- Links are written back after Vercel finishes the deployment.";

  const readme = [
    `# ${project.source_name}`,
    "",
    `Compiled with KreativeCanvas from a ${project.source_type} source (\`${project.source_id}\`).`,
    "",
    "## Files",
    "",
    "- `index.html` — standalone HTML + Tailwind page (served as the live preview).",
    `- \`src/${componentName}.tsx\` — typed React + Tailwind component.`,
    "- `tokens.json` — extracted colors, typography, spacing and radius tokens.",
    "",
    "## Links",
    "",
    linkSection,
    "",
  ].join("\n");

  return [
    { path: "README.md", content: readme },
    { path: "index.html", content: project.html_code },
    { path: "tokens.json", content: `${JSON.stringify(project.design_tokens, null, 2)}\n` },
    { path: `src/${componentName}.tsx`, content: project.tsx_code },
  ];
}

async function ghJson<T>(
  base: string,
  token: string,
  path: string,
  init?: { method?: string; body?: unknown }
): Promise<ApiResult<T>> {
  const res = await fetch(`${base}${path}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      Accept: "application/vnd.github+json",
      "X-GitHub-Api-Version": "2022-11-28",
      "Content-Type": "application/json",
      "User-Agent": "KreativeCanvas",
    },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  let message = res.statusText || `GitHub request failed (${res.status})`;
  if (isRecord(parsed) && typeof parsed.message === "string") message = parsed.message;
  if (!res.ok) return { ok: false, status: res.status, data: null, message };
  return { ok: true, status: res.status, data: (parsed as T) ?? null, message };
}

async function vercelJson<T>(
  base: string,
  token: string,
  teamId: string | undefined,
  path: string,
  init?: { method?: string; body?: unknown }
): Promise<ApiResult<T>> {
  const query = teamId ? `${path.includes("?") ? "&" : "?"}teamId=${encodeURIComponent(teamId)}` : "";
  const res = await fetch(`${base}${path}${query}`, {
    method: init?.method ?? "GET",
    headers: {
      Authorization: `Bearer ${token}`,
      "Content-Type": "application/json",
    },
    body: init?.body === undefined ? undefined : JSON.stringify(init.body),
    cache: "no-store",
  });
  const text = await res.text();
  let parsed: unknown = null;
  if (text) {
    try {
      parsed = JSON.parse(text);
    } catch {
      parsed = null;
    }
  }
  let message = res.statusText || `Vercel request failed (${res.status})`;
  let code: string | undefined;
  if (isRecord(parsed)) {
    if (isRecord(parsed.error)) {
      if (typeof parsed.error.message === "string") message = parsed.error.message;
      if (typeof parsed.error.code === "string") code = parsed.error.code;
    } else if (typeof parsed.message === "string") {
      message = parsed.message;
    }
  }
  if (!res.ok) return { ok: false, status: res.status, data: null, message, code };
  return { ok: true, status: res.status, data: (parsed as T) ?? null, message, code };
}

function isTerminal(state: string): boolean {
  return state === "READY" || state === "ERROR" || state === "CANCELED";
}

export interface ShipProjectInput {
  project: CompiledProject;
  githubToken: string;
  githubOwner?: string;
  repoName?: string;
  vercelToken: string;
  vercelTeamId?: string;
}

export async function shipProject(input: ShipProjectInput): Promise<ShipResult> {
  const { project, githubToken, vercelToken } = input;
  const ghBase = (process.env.GITHUB_API_BASE || "https://api.github.com").replace(/\/+$/, "");
  const vercelBase = (process.env.VERCEL_API_BASE || "https://api.vercel.com").replace(/\/+$/, "");

  // 1. Resolve the GitHub account that owns the new repository.
  let owner = (input.githubOwner ?? "").trim();
  if (!owner) {
    const me = await ghJson<GitHubUserResponse>(ghBase, githubToken, "/user");
    if (!me.ok) {
      if (me.status === 401) throw new ShipError(401, "github_unauthorized", "GitHub rejected the token.");
      throw new ShipError(502, "github_user_failed", me.message);
    }
    owner = me.data?.login ?? "";
    if (!owner) throw new ShipError(502, "github_owner_missing", "Could not resolve the GitHub account for this token.");
  }

  // 2. Create the repository.
  const repo = input.repoName?.trim()
    ? slugify(input.repoName)
    : `kc-${slugify(project.source_name)}-${project.id.slice(0, 6)}`;
  const created = await ghJson<GitHubRepoResponse>(ghBase, githubToken, "/user/repos", {
    method: "POST",
    body: {
      name: repo,
      description: `Compiled with KreativeCanvas from ${project.source_type} source ${project.source_name}`,
      private: false,
      auto_init: false,
    },
  });
  if (!created.ok || !created.data) {
    if (created.status === 401) throw new ShipError(401, "github_unauthorized", "GitHub rejected the token.");
    if (created.status === 422) {
      throw new ShipError(409, "repo_exists", "A GitHub repository with this name already exists. Try a different repository name.");
    }
    throw new ShipError(502, "github_repo_failed", created.message);
  }
  const repoId = created.data.id;
  const repoUrl = created.data.html_url;
  const fullName = created.data.full_name || `${owner}/${repo}`;

  // 3. Commit every generated file in one commit through the Git Data API.
  const files = buildShipFiles(project);
  let committed = false;
  let lastMessage = "Could not commit files to GitHub.";
  for (let attempt = 0; attempt < 3 && !committed; attempt += 1) {
    if (attempt > 0) await sleep(900);
    const tree = await ghJson<GitHubTreeResponse>(ghBase, githubToken, `/repos/${fullName}/git/trees`, {
      method: "POST",
      body: {
        tree: files.map((file) => ({ path: file.path, mode: "100644", type: "blob", content: file.content })),
      },
    });
    if (!tree.ok || !tree.data?.sha) {
      lastMessage = tree.message;
      continue;
    }
    const commit = await ghJson<GitHubCommitResponse>(ghBase, githubToken, `/repos/${fullName}/git/commits`, {
      method: "POST",
      body: { message: `Ship ${project.source_name} from KreativeCanvas`, tree: tree.data.sha },
    });
    if (!commit.ok || !commit.data?.sha) {
      lastMessage = commit.message;
      continue;
    }
    const ref = await ghJson<GitHubRefResponse>(ghBase, githubToken, `/repos/${fullName}/git/refs`, {
      method: "POST",
      body: { ref: "refs/heads/main", sha: commit.data.sha },
    });
    if (!ref.ok) {
      lastMessage = ref.message;
      continue;
    }
    committed = true;
  }
  if (!committed) throw new ShipError(502, "github_commit_failed", lastMessage);

  // 4. Create (or reuse) the Vercel project linked to the new repository.
  const projectName = repo;
  const createProject = await vercelJson<VercelProjectResponse>(vercelBase, vercelToken, input.vercelTeamId, "/v11/projects", {
    method: "POST",
    body: { name: projectName, framework: null, gitRepository: { type: "github", repo: fullName } },
  });
  if (!createProject.ok) {
    if (createProject.status === 401 || createProject.status === 403) {
      throw new ShipError(401, "vercel_unauthorized", "Vercel rejected the token.");
    }
    const alreadyExists =
      createProject.status === 409 ||
      createProject.code === "project_already_exists" ||
      /already exists/i.test(createProject.message);
    if (alreadyExists) {
      const existing = await vercelJson<VercelProjectResponse>(
        vercelBase,
        vercelToken,
        input.vercelTeamId,
        `/v9/projects/${encodeURIComponent(projectName)}`
      );
      if (!existing.ok) throw new ShipError(502, "vercel_project_failed", existing.message);
    } else {
      throw new ShipError(502, "vercel_project_failed", createProject.message);
    }
  }

  // 5. Create a production deployment from the GitHub commit and wait for it.
  const deploy = await vercelJson<VercelDeploymentResponse>(vercelBase, vercelToken, input.vercelTeamId, "/v13/deployments", {
    method: "POST",
    body: {
      name: projectName,
      project: projectName,
      target: "production",
      gitSource: { type: "github", repoId: String(repoId), ref: "main" },
    },
  });
  if (!deploy.ok || !deploy.data) {
    if (deploy.status === 401 || deploy.status === 403) {
      throw new ShipError(401, "vercel_unauthorized", "Vercel rejected the token.");
    }
    throw new ShipError(502, "vercel_deploy_failed", deploy.message);
  }

  let deployment = deploy.data;
  let state = String(deployment.readyState ?? deployment.status ?? "QUEUED").toUpperCase();
  for (let attempt = 0; attempt < 16 && !isTerminal(state); attempt += 1) {
    await sleep(3000);
    const poll = await vercelJson<VercelDeploymentResponse>(
      vercelBase,
      vercelToken,
      input.vercelTeamId,
      `/v13/deployments/${deployment.id}`
    );
    if (!poll.ok || !poll.data) break;
    deployment = poll.data;
    state = String(poll.data.readyState ?? poll.data.status ?? state).toUpperCase();
  }

  const rawUrl = deployment.url ?? "";
  const deployUrl = state === "READY" && rawUrl ? (rawUrl.startsWith("http") ? rawUrl : `https://${rawUrl}`) : null;

  // 6. Persist both live URLs on the compiled project.
  const { data: updated, error } = await supabaseAdmin()
    .from("compiled_projects")
    .update({ github_repo_url: repoUrl, vercel_deploy_url: deployUrl })
    .eq("id", project.id)
    .select("*")
    .maybeSingle();
  if (error) throw new ShipError(500, "save_failed", `Shipped, but could not save the links: ${error.message}`);

  return {
    project: (updated as CompiledProject | null) ?? { ...project, github_repo_url: repoUrl, vercel_deploy_url: deployUrl },
    repoUrl,
    deployUrl,
    deploymentState: state,
    files: files.map((file) => file.path),
  };
}
