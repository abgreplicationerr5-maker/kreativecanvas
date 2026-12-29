export type SourceType = "figma" | "canva";
export type NodeType = "FRAME" | "COMPONENT" | "INSTANCE" | "TEXT" | "RECTANGLE" | "IMAGE" | "GROUP";

export interface DesignNode {
  id: string;
  name: string;
  type: NodeType;
  x: number;
  y: number;
  width: number;
  height: number;
  layout: "VERTICAL" | "HORIZONTAL" | "NONE";
  gap: number;
  padding: [number, number, number, number];
  fill: string | null;
  stroke: string | null;
  radius: number;
  text?: string;
  fontSize?: number;
  fontWeight?: number;
  fontFamily?: string;
  textColor?: string;
  textAlign?: "left" | "center" | "right";
  imageUrl?: string;
  children: DesignNode[];
}

export type TokenRole = "canvas" | "surface" | "ink" | "muted" | "line" | "accent";

export interface DesignTokens {
  colors: Array<{ name: string; value: string; role: TokenRole }>;
  typography: { fontFamily: string; sizes: number[]; weights: number[] };
  spacing: { base: number; scale: number[] };
  radii: number[];
}

export interface SourceFileSummary {
  id: string;
  name: string;
  thumbnail: string | null;
  lastModified: string | null;
  pages?: number;
  width?: number;
  height?: number;
}

export interface FrameSummary {
  id: string;
  name: string;
  width: number;
  height: number;
}

export interface PageSummary {
  id: string;
  name: string;
  frames: FrameSummary[];
}

export interface ExtractionStats {
  nodeCount: number;
  textCount: number;
  frameCount: number;
  componentCount: number;
}

export interface SourceExtraction {
  sourceType: SourceType;
  sourceId: string;
  sourceName: string;
  width: number;
  height: number;
  nodes: DesignNode[];
  tokens: DesignTokens;
  stats: ExtractionStats;
  warnings: string[];
  receivedAt: string;
}

export interface CompilePass {
  name: string;
  ms: number;
}

export interface CompileOutput {
  componentName: string;
  tsxCode: string;
  htmlCode: string;
  previewHtml: string;
  tokens: DesignTokens;
  stats: ExtractionStats;
  passes: CompilePass[];
}

export interface Profile {
  id: string;
  email: string;
  display_name: string | null;
  kreative_sub: string | null;
  created_at: string;
}

export interface CompiledProject {
  id: string;
  user_id: string;
  source_type: SourceType;
  source_id: string;
  source_name: string;
  design_tokens: DesignTokens;
  tsx_code: string;
  html_code: string;
  github_repo_url: string | null;
  vercel_deploy_url: string | null;
  created_at: string;
  version?: number;
  versions?: number;
  latency_ms?: number | null;
  node_count?: number | null;
}

export interface CompileLog {
  id: string;
  project_id: string;
  latency_ms: number;
  node_count: number;
  status: string;
  created_at: string;
}

export interface ShipResult {
  project: CompiledProject;
  repoUrl: string;
  deployUrl: string | null;
  deploymentState: string;
  files: string[];
}
