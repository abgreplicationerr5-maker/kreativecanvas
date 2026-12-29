import { inflateSync } from "node:zlib";
import { buildCanvaExtraction, buildFigmaExtraction } from "@/lib/compiler";
import type { FrameSummary, PageSummary, SourceExtraction, SourceFileSummary } from "@/lib/types";

export class ConnectorError extends Error {
  status: number;
  code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = "ConnectorError";
    this.status = status;
    this.code = code;
  }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function figmaBase(): string {
  return (process.env.FIGMA_API_BASE || "https://api.figma.com").replace(/\/+$/, "");
}

function canvaBase(): string {
  return (process.env.CANVA_API_BASE || "https://api.canva.com").replace(/\/+$/, "");
}

/* ------------------------------------------------------------------ Figma */

async function figmaRequest(
  token: string,
  path: string,
  notFound: { code: string; message: string }
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${figmaBase()}${path}`, {
      headers: { "X-Figma-Token": token },
      cache: "no-store",
    });
  } catch {
    throw new ConnectorError(502, "figma_unreachable", "Figma could not be reached. Try again.");
  }
  if (res.status === 401 || res.status === 403) {
    throw new ConnectorError(403, "figma_forbidden", "Figma rejected the token or this resource is not shared with it.");
  }
  if (res.status === 404) throw new ConnectorError(404, notFound.code, notFound.message);
  if (res.status === 429) {
    throw new ConnectorError(429, "figma_rate_limited", "Figma rate limit reached. Wait a minute and try again.");
  }
  if (!res.ok) throw new ConnectorError(502, "figma_error", `Figma returned HTTP ${res.status}.`);
  try {
    return (await res.json()) as unknown;
  } catch {
    throw new ConnectorError(502, "figma_error", "Figma returned an unreadable response.");
  }
}

/** Lists real Figma files from every project in a team. */
export async function figmaListTeamFiles(token: string, teamId: string): Promise<SourceFileSummary[]> {
  const team = await figmaRequest(token, `/v2/teams/${encodeURIComponent(teamId)}/projects`, {
    code: "figma_team_not_found",
    message: "Figma team not found for this team id.",
  });
  const projectRows = isRecord(team) && Array.isArray(team.projects) ? team.projects.filter(isRecord) : [];
  const projects = projectRows.slice(0, 6);
  const files: SourceFileSummary[] = [];
  let firstError: ConnectorError | null = null;

  for (const project of projects) {
    const projectId = typeof project.id === "string" ? project.id : "";
    if (!projectId) continue;
    try {
      const listing = await figmaRequest(token, `/v1/projects/${encodeURIComponent(projectId)}/files`, {
        code: "figma_project_not_found",
        message: "Figma project not found.",
      });
      const rows = isRecord(listing) && Array.isArray(listing.files) ? listing.files : [];
      for (const row of rows) {
        if (!isRecord(row)) continue;
        const key = typeof row.key === "string" ? row.key : "";
        if (!key) continue;
        files.push({
          id: key,
          name: typeof row.name === "string" && row.name.trim() ? row.name : "Untitled Figma file",
          thumbnail: typeof row.thumbnail_url === "string" ? row.thumbnail_url : null,
          lastModified: typeof row.last_modified === "string" ? row.last_modified : null,
        });
      }
    } catch (error) {
      if (!firstError && error instanceof ConnectorError) firstError = error;
    }
  }

  if (files.length === 0 && firstError) throw firstError;
  return files;
}

/** Fetches a real Figma file, lists its top-level frames, and extracts the chosen frame. */
export async function figmaGetFile(
  token: string,
  fileKey: string,
  nodeId?: string
): Promise<{
  file: { key: string; name: string; lastModified: string | null; thumbnail: string | null; pages: PageSummary[] };
  extraction: SourceExtraction | null;
}> {
  const raw = await figmaRequest(token, `/v1/files/${encodeURIComponent(fileKey)}?depth=4`, {
    code: "figma_file_not_found",
    message: "Figma file not found for this key.",
  });
  if (!isRecord(raw)) throw new ConnectorError(502, "figma_error", "Figma returned an unreadable file.");

  const document = isRecord(raw.document) ? raw.document : {};
  const canvases = Array.isArray(document.children) ? document.children.filter(isRecord) : [];
  const pages: PageSummary[] = [];

  for (const canvas of canvases) {
    if (canvas.type !== "CANVAS") continue;
    const children = Array.isArray(canvas.children) ? canvas.children.filter(isRecord) : [];
    const frames: FrameSummary[] = [];
    for (const child of children) {
      const type = typeof child.type === "string" ? child.type : "";
      if (type !== "FRAME" && type !== "COMPONENT" && type !== "SECTION") continue;
      const id = typeof child.id === "string" ? child.id : "";
      if (!id) continue;
      const box = isRecord(child.absoluteBoundingBox) ? child.absoluteBoundingBox : {};
      frames.push({
        id,
        name: typeof child.name === "string" && child.name.trim() ? child.name : "Frame",
        width: typeof box.width === "number" ? Math.round(box.width) : 0,
        height: typeof box.height === "number" ? Math.round(box.height) : 0,
      });
    }
    pages.push({
      id: typeof canvas.id === "string" ? canvas.id : "",
      name: typeof canvas.name === "string" && canvas.name.trim() ? canvas.name : "Page",
      frames,
    });
  }

  // Best-effort: resolve image fills to temporary download URLs for the real file.
  let imageUrls: Record<string, string> | undefined;
  if (JSON.stringify(raw).includes("imageRef")) {
    try {
      const images = await figmaRequest(token, `/v1/files/${encodeURIComponent(fileKey)}/images`, {
        code: "figma_images_missing",
        message: "Image list is not available for this file.",
      });
      if (isRecord(images) && isRecord(images.meta) && isRecord(images.meta.images)) {
        const map: Record<string, string> = {};
        for (const [ref, url] of Object.entries(images.meta.images)) {
          if (typeof url === "string") map[ref] = url;
        }
        imageUrls = map;
      }
    } catch {
      imageUrls = undefined;
    }
  }

  const allFrames = pages.flatMap((page) => page.frames);
  const chosenId = nodeId && allFrames.some((frame) => frame.id === nodeId) ? nodeId : allFrames[0]?.id;
  const extraction = chosenId ? buildFigmaExtraction(fileKey, raw, chosenId, imageUrls) : null;

  return {
    file: {
      key: fileKey,
      name: typeof raw.name === "string" && raw.name.trim() ? raw.name : "Untitled Figma file",
      lastModified: typeof raw.lastModified === "string" ? raw.lastModified : null,
      thumbnail: typeof raw.thumbnailUrl === "string" ? raw.thumbnailUrl : null,
      pages,
    },
    extraction,
  };
}

/* ------------------------------------------------------------------ Canva */

async function canvaFetch(
  token: string,
  path: string,
  init?: { method?: "GET" | "POST"; body?: unknown }
): Promise<unknown> {
  let res: Response;
  try {
    res = await fetch(`${canvaBase()}${path}`, {
      method: init?.method ?? "GET",
      headers: {
        Authorization: `Bearer ${token}`,
        ...(init?.body !== undefined ? { "Content-Type": "application/json" } : {}),
      },
      body: init?.body !== undefined ? JSON.stringify(init.body) : undefined,
      cache: "no-store",
    });
  } catch {
    throw new ConnectorError(502, "canva_unreachable", "Canva could not be reached. Try again.");
  }

  let data: unknown = null;
  try {
    data = (await res.json()) as unknown;
  } catch {
    data = null;
  }

  if (!res.ok) {
    const message =
      isRecord(data) && typeof data.message === "string" && data.message
        ? data.message
        : `Canva returned HTTP ${res.status}.`;
    if (res.status === 401) throw new ConnectorError(401, "canva_unauthorized", "Canva rejected the token.");
    if (res.status === 403) throw new ConnectorError(403, "canva_forbidden", message);
    if (res.status === 404) throw new ConnectorError(404, "canva_design_not_found", "Canva design not found.");
    if (res.status === 429) {
      throw new ConnectorError(429, "canva_rate_limited", "Canva rate limit reached. Wait a moment and try again.");
    }
    throw new ConnectorError(res.status >= 500 ? 502 : 400, "canva_error", message);
  }
  return data;
}

/** Lists the real designs of the connected Canva account. */
export async function canvaListDesigns(token: string): Promise<SourceFileSummary[]> {
  const data = await canvaFetch(token, "/rest/v1/designs?limit=20");
  const items = isRecord(data) && Array.isArray(data.items) ? data.items.filter(isRecord) : [];
  const designs: SourceFileSummary[] = [];
  for (const item of items) {
    const id = typeof item.id === "string" ? item.id : "";
    if (!id) continue;
    const thumb = isRecord(item.thumbnail) ? item.thumbnail : {};
    designs.push({
      id,
      name: typeof item.title === "string" && item.title.trim() ? item.title : "Untitled design",
      thumbnail: typeof thumb.url === "string" ? thumb.url : null,
      lastModified: typeof item.updated_at === "string" ? item.updated_at : null,
      pages: typeof item.page_count === "number" ? item.page_count : undefined,
    });
  }
  return designs;
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

async function requestExportUrl(token: string, designId: string): Promise<string | null> {
  const started = await canvaFetch(token, "/rest/v1/exports", {
    method: "POST",
    body: { design_id: designId, format: { type: "png", width: 640 } },
  });
  const firstJob = isRecord(started) && isRecord(started.job) ? started.job : {};
  const jobId = typeof firstJob.id === "string" ? firstJob.id : "";
  if (!jobId) return null;

  let job: Record<string, unknown> = firstJob;
  for (let attempt = 0; attempt < 12; attempt += 1) {
    const status = typeof job.status === "string" ? job.status : "";
    if (status === "success") {
      const urls = Array.isArray(job.urls) ? job.urls.filter((u): u is string => typeof u === "string") : [];
      return urls[0] ?? null;
    }
    if (status === "failed") return null;
    await sleep(1500);
    const polled = await canvaFetch(token, `/rest/v1/exports/${encodeURIComponent(jobId)}`);
    job = isRecord(polled) && isRecord(polled.job) ? polled.job : {};
  }
  return null;
}

function clampByte(value: number): number {
  return Math.max(0, Math.min(255, value));
}

function toHex(r: number, g: number, b: number): string {
  return `#${[r, g, b].map((v) => clampByte(v).toString(16).padStart(2, "0")).join("").toUpperCase()}`;
}

function paeth(a: number, b: number, c: number): number {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  if (pa <= pb && pa <= pc) return a;
  if (pb <= pc) return b;
  return c;
}

function samplePalette(pixels: Uint8Array, width: number, height: number, channels: number): string[] {
  const counts = new Map<string, number>();
  const total = width * height;
  const step = Math.max(1, Math.floor(total / 15000));
  for (let index = 0; index < total; index += step) {
    const p = index * channels;
    const alpha = channels === 4 ? pixels[p + 3] : 255;
    if (alpha < 128) continue;
    const r = clampByte(Math.round(pixels[p] / 32) * 32);
    const g = clampByte(Math.round(pixels[p + 1] / 32) * 32);
    const b = clampByte(Math.round(pixels[p + 2] / 32) * 32);
    const hex = toHex(r, g, b);
    counts.set(hex, (counts.get(hex) ?? 0) + 1);
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1])
    .slice(0, 6)
    .map(([hex]) => hex);
}

interface DecodedPng {
  width: number;
  height: number;
  palette: string[];
}

/** Decodes an 8-bit RGB/RGBA non-interlaced PNG for real page dimensions and sampled colors. */
function decodePng(bytes: Uint8Array): DecodedPng | null {
  if (bytes.length < 33) return null;
  const signature = [137, 80, 78, 71, 13, 10, 26, 10];
  for (let i = 0; i < signature.length; i += 1) {
    if (bytes[i] !== signature[i]) return null;
  }

  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  let offset = 8;
  let width = 0;
  let height = 0;
  let bitDepth = 0;
  let colorType = 0;
  let interlace = 0;
  const idat: Uint8Array[] = [];

  while (offset + 8 <= bytes.length) {
    const length = view.getUint32(offset);
    const type = String.fromCharCode(bytes[offset + 4], bytes[offset + 5], bytes[offset + 6], bytes[offset + 7]);
    const dataStart = offset + 8;
    if (dataStart + length > bytes.length) break;
    if (type === "IHDR" && length >= 13) {
      width = view.getUint32(dataStart);
      height = view.getUint32(dataStart + 4);
      bitDepth = bytes[dataStart + 8];
      colorType = bytes[dataStart + 9];
      interlace = bytes[dataStart + 12];
    } else if (type === "IDAT") {
      idat.push(bytes.subarray(dataStart, dataStart + length));
    } else if (type === "IEND") {
      break;
    }
    offset = dataStart + length + 4;
  }

  if (!width || !height) return null;
  if (bitDepth !== 8 || interlace !== 0 || (colorType !== 2 && colorType !== 6)) {
    return { width, height, palette: [] };
  }

  const channels = colorType === 6 ? 4 : 3;
  const stride = width * channels;
  let inflated: Buffer;
  try {
    inflated = inflateSync(Buffer.concat(idat.map((chunk) => Buffer.from(chunk))));
  } catch {
    return { width, height, palette: [] };
  }
  if (inflated.length < (stride + 1) * height) return { width, height, palette: [] };

  const pixels = new Uint8Array(stride * height);
  let previous = new Uint8Array(stride);
  for (let y = 0; y < height; y += 1) {
    const filter = inflated[y * (stride + 1)];
    const rowStart = y * (stride + 1) + 1;
    const row = new Uint8Array(stride);
    for (let x = 0; x < stride; x += 1) {
      const raw = inflated[rowStart + x];
      const left = x >= channels ? row[x - channels] : 0;
      const up = previous[x];
      const upLeft = x >= channels ? previous[x - channels] : 0;
      let value = raw;
      if (filter === 1) value = raw + left;
      else if (filter === 2) value = raw + up;
      else if (filter === 3) value = raw + ((left + up) >> 1);
      else if (filter === 4) value = raw + paeth(left, up, upLeft);
      row[x] = value & 0xff;
    }
    pixels.set(row, y * stride);
    previous = row;
  }

  return { width, height, palette: samplePalette(pixels, width, height, channels) };
}

/** Fetches a real Canva design, samples its exported PNG for dimensions and colors, and builds the extraction. */
export async function canvaGetDesign(
  token: string,
  designId: string
): Promise<{ extraction: SourceExtraction; warnings: string[] }> {
  const warnings: string[] = [];
  const data = await canvaFetch(token, `/rest/v1/designs/${encodeURIComponent(designId)}`);
  const design = isRecord(data) && isRecord(data.design) ? data.design : isRecord(data) ? data : {};
  const id = typeof design.id === "string" && design.id ? design.id : designId;
  const title = typeof design.title === "string" && design.title.trim() ? design.title : "Untitled design";
  const pageCount = typeof design.page_count === "number" && design.page_count > 0 ? design.page_count : 1;
  const thumb = isRecord(design.thumbnail) ? design.thumbnail : {};
  const thumbnailUrl = typeof thumb.url === "string" ? thumb.url : null;

  let pngWidth = 0;
  let pngHeight = 0;
  let palette: string[] = [];
  try {
    const exportUrl = await requestExportUrl(token, designId);
    if (!exportUrl) {
      warnings.push("Canva did not return a PNG export in time, so palette sampling was skipped.");
    } else {
      const imageRes = await fetch(exportUrl, { cache: "no-store" });
      if (!imageRes.ok) {
        warnings.push(`Canva export image returned HTTP ${imageRes.status}, so palette sampling was skipped.`);
      } else {
        const decoded = decodePng(new Uint8Array(await imageRes.arrayBuffer()));
        if (decoded) {
          pngWidth = decoded.width;
          pngHeight = decoded.height;
          palette = decoded.palette;
          if (palette.length === 0) warnings.push("The exported PNG uses an unsupported encoding, so colors were derived from the default palette.");
        } else {
          warnings.push("The exported image could not be decoded, so palette sampling was skipped.");
        }
      }
    }
  } catch (error) {
    warnings.push(`Palette sampling was skipped: ${error instanceof Error ? error.message : "export failed"}.`);
  }

  const width = 1440;
  const pagesIncluded = Math.min(pageCount, 3);
  let height = 900;
  if (pngWidth > 0 && pngHeight > 0) {
    const singlePage = Math.round((width * pngHeight) / pngWidth);
    height = Math.min(2400, Math.max(600, singlePage * pagesIncluded));
  }

  const extraction = buildCanvaExtraction({
    id,
    title,
    width,
    height,
    pages: pageCount,
    thumbnailUrl,
    palette,
  });
  extraction.warnings = [...extraction.warnings, ...warnings];
  return { extraction, warnings: extraction.warnings };
}
