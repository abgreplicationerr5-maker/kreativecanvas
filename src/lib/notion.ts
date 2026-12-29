import type { CompiledProject } from "./types";

export interface NotionSpecInput {
  token: string;
  parentPageId: string;
  project: CompiledProject;
  componentName: string;
}

export interface NotionSpecResult {
  pageId: string;
  url: string;
}

interface NotionRichText {
  type: "text";
  text: { content: string; link?: { url: string } | null };
}

function truncate(text: string, max = 1900): string {
  return text.length <= max ? text : `${text.slice(0, max - 22)}\n… truncated for Notion`;
}

function text(content: string): NotionRichText {
  return { type: "text", text: { content } };
}

function heading2(content: string) {
  return {
    object: "block",
    type: "heading_2",
    heading_2: { rich_text: [text(content)] },
  };
}

function paragraph(content: string) {
  return {
    object: "block",
    type: "paragraph",
    paragraph: { rich_text: [text(content)] },
  };
}

function codeBlock(language: string, code: string) {
  return {
    object: "block",
    type: "code",
    code: { language, rich_text: [text(truncate(code))] },
  };
}

function linkItem(label: string, url: string | null) {
  const richText: NotionRichText[] = url
    ? [text(`${label}: `), { type: "text", text: { content: url, link: { url } } }]
    : [text(`${label}: not available yet`)];
  return {
    object: "block",
    type: "bulleted_list_item",
    bulleted_list_item: { rich_text: richText },
  };
}

export async function createNotionSpec(input: NotionSpecInput): Promise<NotionSpecResult> {
  const { project, componentName } = input;
  const base = (process.env.NOTION_API_BASE || "https://api.notion.com").replace(/\/+$/, "");
  const nodeCount = project.node_count ?? 0;
  const latency = project.latency_ms ?? 0;

  const children = [
    paragraph(
      `Compiled by KreativeCanvas from ${project.source_type} source "${project.source_name}" (id: ${project.source_id}).`
    ),
    heading2("Design tokens"),
    codeBlock("json", JSON.stringify(project.design_tokens, null, 2)),
    heading2("Component hierarchy"),
    paragraph(`Component: ${componentName} · ${nodeCount} nodes · ${latency} ms compile`),
    codeBlock("typescript", project.tsx_code),
    heading2("Links"),
    linkItem("Live Vercel preview", project.vercel_deploy_url),
    linkItem("GitHub repository", project.github_repo_url),
  ];

  const res = await fetch(`${base}/v1/pages`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${input.token}`,
      "Notion-Version": "2022-06-22",
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      parent: { page_id: input.parentPageId },
      properties: {
        title: { title: [text(`Design Spec — ${project.source_name}`)] },
      },
      children,
    }),
    cache: "no-store",
  });

  const raw = await res.text();
  let parsed: unknown = null;
  if (raw) {
    try {
      parsed = JSON.parse(raw);
    } catch {
      parsed = null;
    }
  }

  if (!res.ok) {
    let message = `Notion request failed (${res.status})`;
    if (typeof parsed === "object" && parsed !== null && "message" in parsed) {
      const candidate = (parsed as { message?: unknown }).message;
      if (typeof candidate === "string" && candidate) message = candidate;
    }
    throw new Error(message);
  }

  const record = parsed as { id?: unknown; url?: unknown } | null;
  if (!record || typeof record.id !== "string" || typeof record.url !== "string") {
    throw new Error("Notion returned an unexpected response.");
  }
  return { pageId: record.id, url: record.url };
}
