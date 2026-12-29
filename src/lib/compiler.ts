import type {
  CompileOutput,
  CompilePass,
  DesignNode,
  DesignTokens,
  ExtractionStats,
  NodeType,
  SourceExtraction,
  SourceType,
  TokenRole,
} from "./types";

/* ------------------------------------------------------------------ */
/* Palette + color helpers                                             */
/* ------------------------------------------------------------------ */

const ACCENT = "#2563EB";
const INK = "#09090B";
const WHITE = "#FFFFFF";

const NODE_TYPES: NodeType[] = ["FRAME", "COMPONENT", "INSTANCE", "TEXT", "RECTANGLE", "IMAGE", "GROUP"];
const TOKEN_ROLES: TokenRole[] = ["canvas", "surface", "ink", "muted", "line", "accent"];

function asRecord(value: unknown): Record<string, unknown> | null {
  return typeof value === "object" && value !== null ? (value as Record<string, unknown>) : null;
}

function str(value: unknown, fallback = ""): string {
  return typeof value === "string" ? value : fallback;
}

function num(value: unknown, fallback = 0): number {
  return typeof value === "number" && Number.isFinite(value) ? value : fallback;
}

function clampNum(value: unknown, min: number, max: number, fallback?: number): number {
  const raw = typeof value === "number" && Number.isFinite(value) ? value : fallback ?? min;
  return Math.round(Math.min(max, Math.max(min, raw)));
}

function toHex(r: number, g: number, b: number): string {
  const part = (n: number) => Math.max(0, Math.min(255, Math.round(n))).toString(16).padStart(2, "0");
  return `#${part(r)}${part(g)}${part(b)}`.toUpperCase();
}

function hexToRgb(hex: string): { r: number; g: number; b: number } | null {
  const match = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!match) return null;
  return {
    r: parseInt(match[1].slice(0, 2), 16),
    g: parseInt(match[1].slice(2, 4), 16),
    b: parseInt(match[1].slice(4, 6), 16),
  };
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255;
  const gn = g / 255;
  const bn = b / 255;
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const l = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return { h: 0, s: 0, l };
  const s = delta / (1 - Math.abs(2 * l - 1));
  let h = 0;
  if (max === rn) h = 60 * (((gn - bn) / delta) % 6);
  else if (max === gn) h = 60 * ((bn - rn) / delta + 2);
  else h = 60 * ((rn - gn) / delta + 4);
  if (h < 0) h += 360;
  return { h, s, l };
}

/** Accepts hex, rgb()/rgba() strings or Figma-style { r, g, b } objects in 0..1 (or 0..255). */
function parseColorToHex(input: unknown): string | null {
  if (typeof input !== "string") {
    const rec = asRecord(input);
    if (rec && typeof rec.r === "number" && typeof rec.g === "number" && typeof rec.b === "number") {
      const unit = rec.r <= 1 && rec.g <= 1 && rec.b <= 1;
      const scale = unit ? 255 : 1;
      return toHex(rec.r * scale, rec.g * scale, rec.b * scale);
    }
    return null;
  }
  const value = input.trim().toLowerCase();
  if (!value) return null;
  const hexMatch = /^#([0-9a-f]{3,8})$/.exec(value);
  if (hexMatch) {
    const h = hexMatch[1];
    if (h.length === 3 || h.length === 4) {
      return toHex(parseInt(h[0] + h[0], 16), parseInt(h[1] + h[1], 16), parseInt(h[2] + h[2], 16));
    }
    if (h.length === 6 || h.length === 8) {
      return toHex(parseInt(h.slice(0, 2), 16), parseInt(h.slice(2, 4), 16), parseInt(h.slice(4, 6), 16));
    }
    return null;
  }
  const rgbMatch = /^rgba?\(\s*([0-9.]+)[\s,]+([0-9.]+)[\s,]+([0-9.]+)(?:[\s,/]+([0-9.]+))?\s*\)$/.exec(value);
  if (rgbMatch) {
    const alpha = rgbMatch[4] !== undefined ? parseFloat(rgbMatch[4]) : 1;
    if (alpha <= 0.001) return null;
    return toHex(parseFloat(rgbMatch[1]), parseFloat(rgbMatch[2]), parseFloat(rgbMatch[3]));
  }
  return null;
}

const PALETTE_VALUES = new Set<string>([WHITE, "#FAFAFA", "#D4D4D8", "#71717A", "#3F3F46", INK, ACCENT]);

/** Quantizes any color into the monochrome ink + cobalt system. Never returns purple or indigo. */
function quantizeHex(hex: string): string {
  if (PALETTE_VALUES.has(hex)) return hex;
  const rgb = hexToRgb(hex);
  if (!rgb) return WHITE;
  const { h, s, l } = rgbToHsl(rgb.r, rgb.g, rgb.b);
  if (s > 0.3 && l > 0.18 && l < 0.85 && h >= 195 && h <= 300) return ACCENT;
  if (l < 0.16) return INK;
  if (l < 0.42) return "#3F3F46";
  if (l < 0.68) return "#71717A";
  if (l < 0.88) return "#D4D4D8";
  if (l < 0.97) return "#FAFAFA";
  return WHITE;
}

export function sanitizeColor(input: string | null | undefined, fallback = WHITE): string {
  const parsed = parseColorToHex(input) ?? parseColorToHex(fallback) ?? WHITE;
  return quantizeHex(parsed);
}

function roleForColor(value: string): TokenRole {
  if (value === ACCENT) return "accent";
  if (value === INK || value === "#3F3F46") return "ink";
  if (value === "#71717A") return "muted";
  if (value === "#D4D4D8") return "line";
  if (value === "#FAFAFA") return "surface";
  return "canvas";
}

function isTokenRole(value: unknown): value is TokenRole {
  return typeof value === "string" && (TOKEN_ROLES as string[]).includes(value);
}

function isNodeType(value: unknown): value is NodeType {
  return typeof value === "string" && (NODE_TYPES as string[]).includes(value);
}

function isDarkColor(hex: string): boolean {
  const rgb = hexToRgb(hex);
  if (!rgb) return false;
  return rgbToHsl(rgb.r, rgb.g, rgb.b).l < 0.55;
}

/* ------------------------------------------------------------------ */
/* Stats + tree helpers                                                */
/* ------------------------------------------------------------------ */

function collectNodes(nodes: DesignNode[]): DesignNode[] {
  const out: DesignNode[] = [];
  const walk = (node: DesignNode) => {
    out.push(node);
    node.children.forEach(walk);
  };
  nodes.forEach(walk);
  return out;
}

function countStats(nodes: DesignNode[]): ExtractionStats {
  const all = collectNodes(nodes);
  let textCount = 0;
  let frameCount = 0;
  let componentCount = 0;
  for (const node of all) {
    if (node.type === "TEXT" && str(node.text).trim()) textCount += 1;
    if (node.type === "FRAME") frameCount += 1;
    if (node.type === "COMPONENT" || node.type === "INSTANCE") componentCount += 1;
  }
  return { nodeCount: all.length, textCount, frameCount, componentCount };
}

function safeText(value: unknown, max = 600): string {
  return str(value).replace(/\s+/g, " ").trim().slice(0, max);
}

function bump(map: Map<string, number>, key: string): void {
  map.set(key, (map.get(key) ?? 0) + 1);
}

/* ------------------------------------------------------------------ */
/* Figma extraction                                                    */
/* ------------------------------------------------------------------ */

const FIGMA_MAX_DEPTH = 4;
const FIGMA_MAX_CHILDREN = 30;
const FIGMA_MAX_NODES = 350;

interface ExtractContext {
  originX: number;
  originY: number;
  imageUrls: Record<string, string>;
  colorCounts: Map<string, number>;
  fontFamilies: Map<string, number>;
  fontSizes: Set<number>;
  weights: Set<number>;
  radii: Set<number>;
  spacings: Set<number>;
  warnings: Set<string>;
  count: number;
}

function mapFigmaType(rawType: string): NodeType | null {
  switch (rawType) {
    case "FRAME":
    case "SECTION":
      return "FRAME";
    case "COMPONENT":
    case "COMPONENT_SET":
      return "COMPONENT";
    case "INSTANCE":
      return "INSTANCE";
    case "TEXT":
      return "TEXT";
    case "RECTANGLE":
    case "ELLIPSE":
      return "RECTANGLE";
    case "GROUP":
      return "GROUP";
    default:
      return null;
  }
}

function visiblePaints(paints: unknown): unknown[] {
  if (!Array.isArray(paints)) return [];
  return paints.filter((paint) => {
    const rec = asRecord(paint);
    if (!rec) return false;
    if (rec.visible === false) return false;
    return num(rec.opacity, 1) > 0;
  });
}

function solidFillHex(paints: unknown): string | null {
  for (const paint of visiblePaints(paints)) {
    const rec = asRecord(paint);
    if (!rec || str(rec.type).toUpperCase() !== "SOLID") continue;
    const color = asRecord(rec.color);
    if (!color) continue;
    const alpha = typeof color.a === "number" ? color.a : 1;
    if (alpha <= 0.001) continue;
    const hex = parseColorToHex({
      r: num(color.r, 0),
      g: num(color.g, 0),
      b: num(color.b, 0),
    });
    if (hex) return hex;
  }
  return null;
}

function imageFillInfo(paints: unknown): { isImage: boolean; ref: string | null } {
  for (const paint of visiblePaints(paints)) {
    const rec = asRecord(paint);
    if (!rec || str(rec.type).toUpperCase() !== "IMAGE") continue;
    const ref = str(rec.imageRef);
    return { isImage: true, ref: ref || null };
  }
  return { isImage: false, ref: null };
}

function nearestWeight(value: number): number {
  return Math.min(900, Math.max(100, Math.round(value / 100) * 100));
}

function mapFigmaNode(raw: unknown, depth: number, ctx: ExtractContext): DesignNode | null {
  const rec = asRecord(raw);
  if (!rec) return null;
  if (rec.visible === false) return null;
  if (ctx.count >= FIGMA_MAX_NODES) {
    ctx.warnings.add(`Node limit reached (${FIGMA_MAX_NODES}); deeper layers were skipped.`);
    return null;
  }

  const rawType = str(rec.type).toUpperCase();
  const mappedBase = mapFigmaType(rawType);
  const name = safeText(rec.name, 80) || rawType.toLowerCase() || "Layer";
  const bbox = asRecord(rec.absoluteBoundingBox);
  const x = num(bbox?.x, ctx.originX) - ctx.originX;
  const y = num(bbox?.y, ctx.originY) - ctx.originY;
  const width = Math.max(0, num(bbox?.width, 0));
  const height = Math.max(0, num(bbox?.height, 0));

  const fills = rec.fills;
  const strokes = rec.strokes;
  const solid = solidFillHex(fills);
  const strokeHex = solidFillHex(strokes);
  if (solid) bump(ctx.colorCounts, solid.toUpperCase());
  if (strokeHex) bump(ctx.colorCounts, strokeHex.toUpperCase());

  const imageInfo = imageFillInfo(fills);
  const imageUrl = imageInfo.ref ? ctx.imageUrls[imageInfo.ref] ?? null : null;

  const radiusRaw =
    typeof rec.cornerRadius === "number"
      ? rec.cornerRadius
      : Array.isArray(rec.rectangleCornerRadii) && typeof rec.rectangleCornerRadii[0] === "number"
        ? rec.rectangleCornerRadii[0]
        : 0;
  const radius = clampNum(radiusRaw, 0, 999, 0);

  const isContainerBase =
    rawType === "FRAME" ||
    rawType === "SECTION" ||
    rawType === "COMPONENT" ||
    rawType === "COMPONENT_SET" ||
    rawType === "INSTANCE" ||
    rawType === "GROUP";

  const childRecords = Array.isArray(rec.children) ? rec.children : [];
  const children: DesignNode[] = [];
  if (isContainerBase && childRecords.length > 0) {
    if (depth >= FIGMA_MAX_DEPTH) {
      ctx.warnings.add(`Depth limit (${FIGMA_MAX_DEPTH}) reached at "${name}"; nested layers were trimmed.`);
    } else {
      if (childRecords.length > FIGMA_MAX_CHILDREN) {
        ctx.warnings.add(`"${name}" has ${childRecords.length} children; only the first ${FIGMA_MAX_CHILDREN} were compiled.`);
      }
      for (const childRaw of childRecords.slice(0, FIGMA_MAX_CHILDREN)) {
        const child = mapFigmaNode(childRaw, depth + 1, ctx);
        if (child) children.push(child);
      }
    }
  }

  if (!mappedBase && !imageInfo.isImage && children.length === 0) return null;

  let type: NodeType = mappedBase ?? (imageInfo.isImage ? "IMAGE" : children.length > 0 ? "GROUP" : "RECTANGLE");
  if (imageInfo.isImage && children.length === 0 && type !== "TEXT") type = "IMAGE";

  ctx.count += 1;
  if (radius > 0) ctx.radii.add(radius);

  const layoutRaw = str(rec.layoutMode).toUpperCase();
  const layout: DesignNode["layout"] =
    isContainerBase && layoutRaw === "VERTICAL"
      ? "VERTICAL"
      : isContainerBase && layoutRaw === "HORIZONTAL"
        ? "HORIZONTAL"
        : "NONE";
  const gap = layout === "NONE" ? 0 : clampNum(rec.itemSpacing, 0, 240, 0);
  if (gap > 0) ctx.spacings.add(gap);
  const padding: [number, number, number, number] = [
    clampNum(rec.paddingTop, 0, 240, 0),
    clampNum(rec.paddingRight, 0, 240, 0),
    clampNum(rec.paddingBottom, 0, 240, 0),
    clampNum(rec.paddingLeft, 0, 240, 0),
  ];
  padding.forEach((value) => {
    if (value > 0) ctx.spacings.add(value);
  });

  const node: DesignNode = {
    id: str(rec.id) || `${rawType.toLowerCase() || "node"}-${ctx.count}`,
    name,
    type,
    x: clampNum(x, -8000, 8000, 0),
    y: clampNum(y, -8000, 8000, 0),
    width: clampNum(width, 0, 8000, 0),
    height: clampNum(height, 0, 8000, 0),
    layout,
    gap,
    padding,
    fill: solid ? sanitizeColor(solid) : null,
    stroke: strokeHex ? sanitizeColor(strokeHex) : null,
    radius,
    children,
  };
  if (imageUrl) node.imageUrl = imageUrl;

  if (type === "TEXT") {
    node.text = str(rec.characters).slice(0, 600);
    const style = asRecord(rec.style);
    const size = clampNum(style?.fontSize, 8, 160, 16);
    const weight = nearestWeight(clampNum(style?.fontWeight, 100, 900, 400));
    const family = safeText(style?.fontFamily, 60) || "Inter";
    const alignRaw = str(style?.textAlignHorizontal).toUpperCase();
    node.fontSize = size;
    node.fontWeight = weight;
    node.fontFamily = family;
    node.textAlign = alignRaw === "CENTER" ? "center" : alignRaw === "RIGHT" ? "right" : "left";
    node.textColor = solid ? sanitizeColor(solid) : INK;
    ctx.fontSizes.add(size);
    ctx.weights.add(weight);
    bump(ctx.fontFamilies, family);
  }

  return node;
}

function tokensFromContext(ctx: ExtractContext): DesignTokens {
  const sortedColors = Array.from(ctx.colorCounts.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
  const colors: DesignTokens["colors"] = [];
  const seen = new Set<string>();
  for (const [raw] of sortedColors) {
    const value = sanitizeColor(raw);
    if (seen.has(value)) continue;
    seen.add(value);
    colors.push({ name: `color-${colors.length + 1}`, value, role: roleForColor(value) });
    if (colors.length >= 10) break;
  }
  const family = Array.from(ctx.fontFamilies.entries()).sort((a, b) => b[1] - a[1])[0]?.[0] ?? "Inter";
  const sizes = Array.from(ctx.fontSizes).sort((a, b) => a - b).slice(0, 12);
  const weights = Array.from(ctx.weights).sort((a, b) => a - b);
  const radii = Array.from(ctx.radii).sort((a, b) => a - b).slice(0, 10);
  const spacingSet = new Set<number>([4, 8, 12, 16, 24, 32, 48, 64]);
  ctx.spacings.forEach((value) => {
    if (value >= 1 && value <= 240) spacingSet.add(Math.round(value));
  });
  const scale = Array.from(spacingSet).sort((a, b) => a - b).slice(0, 18);
  return {
    colors,
    typography: {
      fontFamily: family,
      sizes: sizes.length > 0 ? sizes : [14, 16, 20, 32],
      weights: weights.length > 0 ? weights : [400, 500, 600],
    },
    spacing: { base: 4, scale },
    radii: radii.length > 0 ? radii : [0, 4, 8],
  };
}

interface FrameCandidate {
  node: unknown;
}

export function buildFigmaExtraction(
  fileKey: string,
  file: unknown,
  nodeId?: string,
  imageUrls?: Record<string, string>
): SourceExtraction {
  const root = asRecord(file);
  const fileName = safeText(root?.name, 80) || "Figma file";
  const doc = asRecord(root?.document);
  const canvases = Array.isArray(doc?.children) ? (doc.children as unknown[]) : [];
  const warnings = new Set<string>();

  const candidates: FrameCandidate[] = [];
  for (const canvasRaw of canvases) {
    const canvas = asRecord(canvasRaw);
    if (!canvas || str(canvas.type).toUpperCase() !== "CANVAS") continue;
    const kids = Array.isArray(canvas.children) ? (canvas.children as unknown[]) : [];
    for (const kid of kids) {
      const rec = asRecord(kid);
      if (!rec || rec.visible === false) continue;
      const t = str(rec.type).toUpperCase();
      if (t === "FRAME" || t === "COMPONENT" || t === "COMPONENT_SET" || t === "SECTION") {
        candidates.push({ node: kid });
      }
    }
  }

  const normalizedTarget = nodeId ? nodeId.trim().replace(/-/g, ":") : "";
  let chosen: FrameCandidate | null = null;
  if (normalizedTarget) {
    chosen =
      candidates.find((candidate) => {
        const rec = asRecord(candidate.node);
        return str(rec?.id).replace(/-/g, ":") === normalizedTarget;
      }) ?? null;
    if (!chosen) {
      warnings.add(`Node ${nodeId} was not found as a top-level frame; the first frame was compiled instead.`);
    }
  }
  if (!chosen) chosen = candidates[0] ?? null;

  if (!chosen) {
    for (const canvasRaw of canvases) {
      const canvas = asRecord(canvasRaw);
      const kids = Array.isArray(canvas?.children) ? (canvas.children as unknown[]) : [];
      for (const kid of kids) {
        const rec = asRecord(kid);
        if (rec && rec.visible !== false) {
          chosen = { node: kid };
          break;
        }
      }
      if (chosen) break;
    }
  }

  if (!chosen) {
    warnings.add("No frames were found in this Figma file.");
    const emptyTokens: DesignTokens = {
      colors: [
        { name: "canvas", value: WHITE, role: "canvas" },
        { name: "ink", value: INK, role: "ink" },
        { name: "accent", value: ACCENT, role: "accent" },
      ],
      typography: { fontFamily: "Inter", sizes: [14, 16, 20, 32], weights: [400, 500, 600] },
      spacing: { base: 4, scale: [4, 8, 12, 16, 24, 32, 48, 64] },
      radii: [0, 4, 8],
    };
    return {
      sourceType: "figma",
      sourceId: `${fileKey}:empty`,
      sourceName: fileName,
      width: 1440,
      height: 900,
      nodes: [],
      tokens: emptyTokens,
      stats: { nodeCount: 0, textCount: 0, frameCount: 0, componentCount: 0 },
      warnings: Array.from(warnings),
      receivedAt: new Date().toISOString(),
    };
  }

  const frameRec = asRecord(chosen.node);
  const bbox = asRecord(frameRec?.absoluteBoundingBox);
  const originX = num(bbox?.x, 0);
  const originY = num(bbox?.y, 0);
  const frameWidth = Math.max(1, Math.round(num(bbox?.width, 1440)));
  const frameHeight = Math.max(1, Math.round(num(bbox?.height, 900)));

  const ctx: ExtractContext = {
    originX,
    originY,
    imageUrls: imageUrls ?? {},
    colorCounts: new Map(),
    fontFamilies: new Map(),
    fontSizes: new Set(),
    weights: new Set(),
    radii: new Set(),
    spacings: new Set(),
    warnings,
    count: 0,
  };

  const mapped = mapFigmaNode(chosen.node, 0, ctx);
  const nodes = mapped ? [mapped] : [];
  const frameName = safeText(frameRec?.name, 80) || fileName;
  const tokens = tokensFromContext(ctx);

  return {
    sourceType: "figma",
    sourceId: `${fileKey}:${str(frameRec?.id) || "frame"}`,
    sourceName: frameName,
    width: mapped ? Math.max(1, Math.round(mapped.width)) : frameWidth,
    height: mapped ? Math.max(1, Math.round(mapped.height)) : frameHeight,
    nodes,
    tokens,
    stats: countStats(nodes),
    warnings: Array.from(warnings),
    receivedAt: new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* Canva extraction                                                    */
/* ------------------------------------------------------------------ */

interface CanvaTextOptions {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  text: string;
  fontSize: number;
  fontWeight: number;
  color: string;
  align?: "left" | "center" | "right";
}

function canvaText(options: CanvaTextOptions): DesignNode {
  return {
    id: options.id,
    name: options.name,
    type: "TEXT",
    x: options.x,
    y: options.y,
    width: options.width,
    height: options.height,
    layout: "NONE",
    gap: 0,
    padding: [0, 0, 0, 0],
    fill: null,
    stroke: null,
    radius: 0,
    text: options.text,
    fontSize: options.fontSize,
    fontWeight: options.fontWeight,
    fontFamily: "Inter",
    textColor: options.color,
    textAlign: options.align ?? "left",
    children: [],
  };
}

function canvaRect(id: string, name: string, x: number, y: number, width: number, height: number, fill: string, radius = 0): DesignNode {
  return {
    id,
    name,
    type: "RECTANGLE",
    x,
    y,
    width,
    height,
    layout: "NONE",
    gap: 0,
    padding: [0, 0, 0, 0],
    fill,
    stroke: null,
    radius,
    children: [],
  };
}

export function buildCanvaExtraction(meta: {
  id: string;
  title: string;
  width: number;
  height: number;
  pages: number;
  thumbnailUrl?: string | null;
  palette?: string[];
}): SourceExtraction {
  const warnings: string[] = [];
  const title = safeText(meta.title, 120) || "Canva design";
  const width = clampNum(meta.width, 320, 2400, 1440) || 1440;
  const height = clampNum(meta.height, 320, 6000, 900) || 900;
  const pages = clampNum(meta.pages, 1, 24, 1) || 1;

  const rawPalette = Array.isArray(meta.palette) ? meta.palette.filter((c): c is string => typeof c === "string") : [];
  const palette: string[] = [];
  for (const raw of rawPalette) {
    if (!parseColorToHex(raw)) continue;
    const value = sanitizeColor(raw);
    if (!palette.includes(value)) palette.push(value);
  }
  if (palette.length === 0) {
    warnings.push("No preview colors were available from Canva; the component uses the KreativeCanvas monochrome palette.");
  }

  const margin = 64;
  const contentW = Math.max(200, width - margin * 2);
  const children: DesignNode[] = [];

  children.push(
    canvaText({
      id: `${meta.id}:headline`,
      name: "Headline",
      x: margin,
      y: margin,
      width: contentW,
      height: 72,
      text: title,
      fontSize: 56,
      fontWeight: 600,
      color: INK,
    })
  );
  children.push(
    canvaText({
      id: `${meta.id}:subtitle`,
      name: "Subtitle",
      x: margin,
      y: margin + 84,
      width: contentW,
      height: 28,
      text: `${pages} page${pages === 1 ? "" : "s"} · Canva design`,
      fontSize: 20,
      fontWeight: 400,
      color: "#71717A",
    })
  );
  children.push(canvaRect(`${meta.id}:rule`, "Rule", margin, margin + 128, contentW, 1, "#E5E7EB"));

  let cursorY = margin + 128 + 1 + 28;
  const thumbnail = typeof meta.thumbnailUrl === "string" && meta.thumbnailUrl.trim() ? meta.thumbnailUrl.trim() : "";
  if (thumbnail) {
    children.push({
      id: `${meta.id}:image`,
      name: `${title} preview`,
      type: "IMAGE",
      x: margin,
      y: cursorY,
      width: contentW,
      height: 320,
      layout: "NONE",
      gap: 0,
      padding: [0, 0, 0, 0],
      fill: null,
      stroke: null,
      radius: 4,
      imageUrl: thumbnail,
      children: [],
    });
    cursorY += 320 + 24;
  }

  const cols = Math.min(3, pages);
  const gap = 16;
  const cardW = Math.max(80, Math.floor((contentW - gap * (cols - 1)) / cols));
  const cardH = 168;
  const cardCount = Math.min(pages, 6);
  for (let i = 0; i < cardCount; i += 1) {
    const col = i % cols;
    const row = Math.floor(i / cols);
    const cx = margin + col * (cardW + gap);
    const cy = cursorY + row * (cardH + gap);
    const fill = palette.length > 0 ? palette[(i + 1) % palette.length] : "#FAFAFA";
    const labelColor = isDarkColor(fill) ? WHITE : INK;
    children.push({
      id: `${meta.id}:page-${i + 1}`,
      name: `Page ${i + 1}`,
      type: "FRAME",
      x: cx,
      y: cy,
      width: cardW,
      height: cardH,
      layout: "NONE",
      gap: 0,
      padding: [0, 0, 0, 0],
      fill,
      stroke: "#E5E7EB",
      radius: 8,
      children: [
        canvaText({
          id: `${meta.id}:page-${i + 1}:label`,
          name: "Page label",
          x: cx + 14,
          y: cy + 14,
          width: Math.max(40, cardW - 28),
          height: 18,
          text: `Page ${i + 1}`,
          fontSize: 13,
          fontWeight: 500,
          color: labelColor,
        }),
        canvaRect(`${meta.id}:page-${i + 1}:mark`, "Accent mark", cx + 14, cy + cardH - 18, 36, 4, ACCENT, 2),
      ],
    });
  }

  const cardRows = Math.ceil(cardCount / cols);
  const naturalHeight = cursorY + cardRows * (cardH + gap) - gap + margin;
  const finalHeight = Math.max(height, naturalHeight);

  const rootNode: DesignNode = {
    id: `${meta.id}:root`,
    name: title,
    type: "FRAME",
    x: 0,
    y: 0,
    width,
    height: finalHeight,
    layout: "NONE",
    gap: 0,
    padding: [margin, margin, margin, margin],
    fill: WHITE,
    stroke: null,
    radius: 0,
    children,
  };

  const colors: DesignTokens["colors"] = [
    { name: "canvas", value: WHITE, role: "canvas" },
    { name: "ink", value: INK, role: "ink" },
    { name: "accent", value: ACCENT, role: "accent" },
  ];
  const seen = new Set(colors.map((c) => c.value));
  palette.forEach((value, index) => {
    if (seen.has(value) || colors.length >= 12) return;
    seen.add(value);
    colors.push({ name: `color-${index + 1}`, value, role: roleForColor(value) });
  });

  const nodes = [rootNode];
  return {
    sourceType: "canva",
    sourceId: meta.id || `canva-${Date.now()}`,
    sourceName: title,
    width,
    height: finalHeight,
    nodes,
    tokens: {
      colors,
      typography: { fontFamily: "Inter", sizes: [56, 20, 14], weights: [400, 500, 600] },
      spacing: { base: 4, scale: [4, 8, 12, 16, 24, 32, 48, 64] },
      radii: [0, 2, 4, 8],
    },
    stats: countStats(nodes),
    warnings,
    receivedAt: new Date().toISOString(),
  };
}

/* ------------------------------------------------------------------ */
/* Compiler passes                                                     */
/* ------------------------------------------------------------------ */

function uniqNumbers(values: unknown, min: number, max: number): number[] {
  if (!Array.isArray(values)) return [];
  const out = new Set<number>();
  for (const value of values) {
    if (typeof value === "number" && Number.isFinite(value)) {
      out.add(Math.round(Math.min(max, Math.max(min, value))));
    }
  }
  return Array.from(out).sort((a, b) => a - b);
}

function colorsFromNodes(nodes: DesignNode[]): DesignTokens["colors"] {
  const counts = new Map<string, number>();
  for (const node of collectNodes(nodes)) {
    const values = [node.fill, node.stroke, node.textColor];
    for (const raw of values) {
      if (typeof raw !== "string" || !raw) continue;
      const value = sanitizeColor(raw);
      counts.set(value, (counts.get(value) ?? 0) + 1);
    }
  }
  return Array.from(counts.entries())
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 8)
    .map(([value], index) => ({ name: `color-${index + 1}`, value, role: roleForColor(value) }));
}

/** Pass 2: normalize and audit the token set. */
function normalizeTokens(input: DesignTokens | null | undefined, nodes: DesignNode[]): DesignTokens {
  const rawColors: unknown[] = input && Array.isArray(input.colors) ? (input.colors as unknown[]) : [];
  const colors: DesignTokens["colors"] = [];
  const seen = new Set<string>();

  const addColor = (name: string, value: string, role: TokenRole) => {
    const finalValue = role === "accent" ? ACCENT : value;
    if (seen.has(finalValue)) {
      const existing = colors.find((c) => c.value === finalValue);
      if (existing && existing.role === "canvas" && role !== "canvas" && role !== "surface") existing.role = role;
      return;
    }
    seen.add(finalValue);
    colors.push({ name: name || `color-${colors.length + 1}`, value: finalValue, role });
  };

  if (rawColors.length === 0) {
    colorsFromNodes(nodes).forEach((c) => addColor(c.name, c.value, c.role));
  } else {
    for (const rawColor of rawColors) {
      if (colors.length >= 12) break;
      const rec = asRecord(rawColor);
      if (!rec || typeof rec.value !== "string") continue;
      const value = sanitizeColor(rec.value);
      const role: TokenRole = isTokenRole(rec.role) ? rec.role : roleForColor(value);
      const name = safeText(rec.name, 40) || `color-${colors.length + 1}`;
      addColor(name, value, role);
    }
  }

  const ensureRole = (name: string, value: string, role: TokenRole) => {
    if (colors.some((c) => c.role === role)) return;
    const existing = colors.find((c) => c.value === value);
    if (existing) {
      existing.role = role;
      return;
    }
    colors.push({ name, value, role });
    seen.add(value);
  };
  ensureRole("canvas", WHITE, "canvas");
  ensureRole("ink", INK, "ink");
  ensureRole("accent", ACCENT, "accent");

  const typography = input?.typography;
  const family = auditText(safeText(typography?.fontFamily, 60)) || "Inter";
  const sizes = uniqNumbers(typography?.sizes, 8, 160).slice(0, 12);
  const weights = uniqNumbers(typography?.weights, 100, 900);
  const radii = uniqNumbers(input?.radii, 0, 999).slice(0, 10);
  const spacingInput = input?.spacing;
  const base = clampNum(spacingInput?.base, 1, 16, 4) || 4;
  const scale = uniqNumbers(spacingInput?.scale, 1, 256).slice(0, 16);

  return {
    colors,
    typography: {
      fontFamily: family,
      sizes: sizes.length > 0 ? sizes : [14, 16, 20, 32],
      weights: weights.length > 0 ? weights : [400, 500, 600],
    },
    spacing: { base, scale: scale.length > 0 ? scale : [4, 8, 12, 16, 24, 32, 48, 64] },
    radii: radii.length > 0 ? radii : [0, 4, 8],
  };
}

/** Pass 1: deep-clone and clamp the node tree so codegen stays bounded. */
function pruneNodes(input: DesignNode[]): DesignNode[] {
  let count = 0;
  const seenIds = new Set<string>();

  const walk = (node: DesignNode, depth: number): DesignNode | null => {
    if (!node || typeof node !== "object") return null;
    if (count >= 350 || depth > 4) return null;
    count += 1;
    const rawId = typeof node.id === "string" && node.id ? node.id : `node-${count}`;
    const id = seenIds.has(rawId) ? `${rawId}-${count}` : rawId;
    seenIds.add(id);
    const rawPadding: unknown[] = Array.isArray(node.padding) ? (node.padding as unknown[]) : [];
    const children: DesignNode[] = [];
    const kids = Array.isArray(node.children) ? node.children.slice(0, 30) : [];
    const clean: DesignNode = {
      id: id.slice(0, 120),
      name: safeText(node.name, 80) || "Layer",
      type: isNodeType(node.type) ? node.type : "FRAME",
      x: clampNum(node.x, -8000, 8000, 0),
      y: clampNum(node.y, -8000, 8000, 0),
      width: clampNum(node.width, 0, 8000, 0),
      height: clampNum(node.height, 0, 8000, 0),
      layout: node.layout === "VERTICAL" || node.layout === "HORIZONTAL" ? node.layout : "NONE",
      gap: clampNum(node.gap, 0, 240, 0),
      padding: [
        clampNum(rawPadding[0], 0, 240, 0),
        clampNum(rawPadding[1], 0, 240, 0),
        clampNum(rawPadding[2], 0, 240, 0),
        clampNum(rawPadding[3], 0, 240, 0),
      ],
      fill: typeof node.fill === "string" && node.fill ? sanitizeColor(node.fill) : null,
      stroke: typeof node.stroke === "string" && node.stroke ? sanitizeColor(node.stroke) : null,
      radius: clampNum(node.radius, 0, 999, 0),
      children,
    };
    if (typeof node.text === "string") clean.text = node.text.slice(0, 600);
    if (typeof node.fontSize === "number" && Number.isFinite(node.fontSize)) clean.fontSize = clampNum(node.fontSize, 8, 160, 16);
    if (typeof node.fontWeight === "number" && Number.isFinite(node.fontWeight)) clean.fontWeight = clampNum(node.fontWeight, 100, 900, 400);
    if (typeof node.fontFamily === "string") clean.fontFamily = safeText(node.fontFamily, 60);
    if (typeof node.textColor === "string" && node.textColor) clean.textColor = sanitizeColor(node.textColor, INK);
    if (node.textAlign === "left" || node.textAlign === "center" || node.textAlign === "right") clean.textAlign = node.textAlign;
    if (typeof node.imageUrl === "string" && node.imageUrl.trim()) clean.imageUrl = node.imageUrl.trim().slice(0, 2000);
    for (const kid of kids) {
      const mapped = walk(kid, depth + 1);
      if (mapped) children.push(mapped);
    }
    return clean;
  };

  return (Array.isArray(input) ? input : []).map((node) => walk(node, 0)).filter((node): node is DesignNode => node !== null);
}

interface LayoutPlan {
  isFlex: boolean;
  flexClasses: string[];
}

/** Pass 3: map auto-layout to flex classes and everything else to absolute placement. */
function planLayout(node: DesignNode): LayoutPlan {
  const containerLike = node.type === "FRAME" || node.type === "COMPONENT" || node.type === "INSTANCE" || node.type === "GROUP";
  if (!containerLike || node.children.length === 0) return { isFlex: false, flexClasses: [] };
  if (node.layout !== "VERTICAL" && node.layout !== "HORIZONTAL") return { isFlex: false, flexClasses: [] };
  const flexClasses: string[] = ["flex", node.layout === "VERTICAL" ? "flex-col" : "flex-row", "items-start"];
  const gap = Math.round(node.gap);
  if (gap > 0) flexClasses.push(`gap-[${gap}px]`);
  const pt = Math.round(Math.max(0, node.padding[0]));
  const pr = Math.round(Math.max(0, node.padding[1]));
  const pb = Math.round(Math.max(0, node.padding[2]));
  const pl = Math.round(Math.max(0, node.padding[3]));
  if (pt > 0) flexClasses.push(`pt-[${pt}px]`);
  if (pr > 0) flexClasses.push(`pr-[${pr}px]`);
  if (pb > 0) flexClasses.push(`pb-[${pb}px]`);
  if (pl > 0) flexClasses.push(`pl-[${pl}px]`);
  return { isFlex: true, flexClasses };
}

/* ------------------------------------------------------------------ */
/* Code synthesis                                                      */
/* ------------------------------------------------------------------ */

type RenderMode = "jsx" | "html";
type Placement = "root" | "flow" | "absolute";

interface RenderCtx {
  mode: RenderMode;
  plans: Map<DesignNode, LayoutPlan>;
}

function indentBlock(block: string, spaces: number): string {
  const prefix = " ".repeat(spaces);
  return block
    .split("\n")
    .map((line) => (line.trim() ? prefix + line : ""))
    .join("\n");
}

function cls(...parts: Array<string | null | undefined | false>): string {
  return parts.filter((part): part is string => Boolean(part)).join(" ");
}

function escapeAttr(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/{/g, "&#123;")
    .replace(/}/g, "&#125;");
}

function escapeText(value: string): string {
  return value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");
}

const WEIGHT_CLASSES: Array<[number, string]> = [
  [900, "font-black"],
  [800, "font-extrabold"],
  [700, "font-bold"],
  [600, "font-semibold"],
  [500, "font-medium"],
  [400, "font-normal"],
  [300, "font-light"],
  [200, "font-extralight"],
  [100, "font-thin"],
];

function weightClass(weight: number | undefined): string {
  const target = typeof weight === "number" && Number.isFinite(weight) ? weight : 400;
  let best = "font-normal";
  let bestDiff = Number.POSITIVE_INFINITY;
  for (const [value, className] of WEIGHT_CLASSES) {
    const diff = Math.abs(value - target);
    if (diff < bestDiff) {
      bestDiff = diff;
      best = className;
    }
  }
  return best;
}

function bgClass(color: string | null | undefined): string | null {
  if (!color) return null;
  return `bg-[${sanitizeColor(color)}]`;
}

function borderClass(color: string | null | undefined): string | null {
  if (!color) return null;
  return `border border-[${sanitizeColor(color)}]`;
}

function radiusClass(radius: number | undefined): string | null {
  const value = Math.round(radius ?? 0);
  if (value <= 0) return null;
  // Crisp anti-slop default: keep corners controlled even when the source uses pill radii.
  return `rounded-[${Math.min(value, 16)}px]`;
}

function textColorClass(color: string | null | undefined): string {
  return `text-[${sanitizeColor(color ?? INK, INK)}]`;
}

function geometryClasses(node: DesignNode, placement: Placement, parentX: number, parentY: number): string[] {
  const out: string[] = [];
  const w = Math.max(0, Math.round(node.width));
  const h = Math.max(0, Math.round(node.height));
  const isText = node.type === "TEXT";
  if (placement === "absolute") {
    out.push("absolute", `left-[${Math.round(node.x - parentX)}px]`, `top-[${Math.round(node.y - parentY)}px]`);
    if (w > 0) out.push(`w-[${w}px]`);
    if (!isText && h > 0) out.push(`h-[${h}px]`);
  } else if (placement === "flow") {
    if (w > 0) out.push(`w-[${w}px]`, "max-w-full", "shrink-0");
    if (!isText && h > 0) out.push(`h-[${h}px]`);
  }
  return out;
}

function isContainerNode(node: DesignNode): boolean {
  return (
    (node.type === "FRAME" || node.type === "COMPONENT" || node.type === "INSTANCE" || node.type === "GROUP") &&
    node.children.length > 0
  );
}

function renderLeaf(node: DesignNode, placement: Placement, ctx: RenderCtx, level: number, parentX: number, parentY: number): string {
  const isJsx = ctx.mode === "jsx";
  const clsAttr = isJsx ? "className" : "class";
  const pad = "  ".repeat(level);
  const attr = (classes: string) => (isJsx ? classes : escapeAttr(classes));
  const geo = geometryClasses(node, placement, parentX, parentY);

  if (node.type === "TEXT") {
    const text = safeText(node.text, 600);
    if (!text) return "";
    const size = Math.min(160, Math.max(8, Math.round(node.fontSize ?? 16)));
    const tag = size >= 32 ? "h1" : size >= 24 ? "h2" : size >= 18 ? "h3" : "p";
    const classes = cls(
      ...geo,
      ...(placement === "root" ? ["relative", "mx-auto", "w-full"] : []),
      `text-[${size}px]`,
      weightClass(node.fontWeight),
      "leading-[1.15]",
      "tracking-tight",
      textColorClass(node.textColor),
      node.textAlign === "center" ? "text-center" : node.textAlign === "right" ? "text-right" : "text-left",
      "break-words"
    );
    if (isJsx) return `${pad}<${tag} ${clsAttr}="${classes}">{${JSON.stringify(text)}}</${tag}>`;
    return `${pad}<${tag} ${clsAttr}="${attr(classes)}">${escapeText(text)}</${tag}>`;
  }

  if (node.type === "IMAGE" || (typeof node.imageUrl === "string" && node.imageUrl.length > 0)) {
    const radius = radiusClass(node.radius) ?? "rounded-[2px]";
    const classes = cls(...geo, "object-cover", radius);
    const url = typeof node.imageUrl === "string" && node.imageUrl.trim() ? node.imageUrl.trim() : "";
    if (url) {
      const alt = escapeAttr(safeText(node.name, 80) || "Design image");
      return `${pad}<img src="${escapeAttr(url)}" alt="${alt}" ${clsAttr}="${attr(classes)}" />`;
    }
    const fallback = cls(...geo, "border", "border-[#E5E7EB]", "bg-[#FAFAFA]", radius);
    return `${pad}<div ${clsAttr}="${attr(fallback)}"></div>`;
  }

  if (!node.fill && !node.stroke) return "";
  const classes = cls(...geo, bgClass(node.fill), borderClass(node.stroke), radiusClass(node.radius));
  if (!classes) return "";
  return `${pad}<div ${clsAttr}="${attr(classes)}"></div>`;
}

function renderContainer(
  node: DesignNode,
  placement: Placement,
  ctx: RenderCtx,
  level: number,
  parentX: number,
  parentY: number
): string {
  const isJsx = ctx.mode === "jsx";
  const plan = ctx.plans.get(node);
  const isFlex = plan?.isFlex ?? false;
  const flexClasses = plan?.flexClasses ?? [];
  const parts: string[] = [];
  const w = Math.max(0, Math.round(node.width));
  const h = Math.max(0, Math.round(node.height));

  if (placement === "root") {
    parts.push("relative", "mx-auto", "w-full", `max-w-[${Math.max(1, w)}px]`, `min-h-[${Math.max(1, h)}px]`, "overflow-hidden");
  } else if (placement === "flow") {
    parts.push("relative");
    if (w > 0) parts.push(`w-[${w}px]`, "max-w-full", "shrink-0");
    if (h > 0) parts.push(`min-h-[${h}px]`);
  } else {
    parts.push("absolute", `left-[${Math.round(node.x - parentX)}px]`, `top-[${Math.round(node.y - parentY)}px]`);
    if (w > 0) parts.push(`w-[${w}px]`);
    if (h > 0) parts.push(`h-[${h}px]`);
  }
  if (isFlex) parts.push(...flexClasses);

  const classes = cls(
    ...parts,
    bgClass(node.fill ?? (placement === "root" ? WHITE : null)),
    borderClass(node.stroke),
    radiusClass(node.radius)
  );
  const tag = placement === "root" ? "section" : "div";
  const clsAttr = isJsx ? "className" : "class";
  const attrValue = isJsx ? classes : escapeAttr(classes);
  const pad = "  ".repeat(level);
  const childPlacement: "flow" | "absolute" = isFlex ? "flow" : "absolute";
  const inner = node.children
    .map((child) => renderNode(child, childPlacement, ctx, level + 1, node.x, node.y))
    .filter(Boolean)
    .join("\n");
  if (!inner) return `${pad}<${tag} ${clsAttr}="${attrValue}"></${tag}>`;
  return `${pad}<${tag} ${clsAttr}="${attrValue}">\n${inner}\n${pad}</${tag}>`;
}

function renderNode(
  node: DesignNode,
  placement: Placement,
  ctx: RenderCtx,
  level: number,
  parentX: number,
  parentY: number
): string {
  if (isContainerNode(node)) return renderContainer(node, placement, ctx, level, parentX, parentY);
  return renderLeaf(node, placement, ctx, level, parentX, parentY);
}

function renderTopLevel(node: DesignNode, ctx: RenderCtx, level: number): string {
  if (isContainerNode(node)) return renderContainer(node, "root", ctx, level, 0, 0);
  const leaf = renderLeaf({ ...node, x: 0, y: 0 }, "absolute", ctx, level + 1, 0, 0);
  if (!leaf) return "";
  const isJsx = ctx.mode === "jsx";
  const clsAttr = isJsx ? "className" : "class";
  const pad = "  ".repeat(level);
  const w = Math.max(1, Math.round(node.width));
  const h = Math.max(1, Math.round(node.height));
  const classes = cls(
    "relative",
    "mx-auto",
    "w-full",
    `max-w-[${w}px]`,
    `min-h-[${h}px]`,
    "overflow-hidden",
    bgClass(node.fill ?? WHITE) ?? "bg-[#FFFFFF]"
  );
  const attrValue = isJsx ? classes : escapeAttr(classes);
  return `${pad}<section ${clsAttr}="${attrValue}">\n${leaf}\n${pad}</section>`;
}

function componentNameFrom(raw: unknown): string {
  const source = str(raw, "Frame").normalize("NFKD");
  const words = source
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean)
    .filter((word) => !/(gradient|indigo|purple|violet|fuchsia)/i.test(word));
  let name = words.map((word) => word.charAt(0).toUpperCase() + word.slice(1)).join("");
  if (!name) name = "Frame";
  if (/^[0-9]/.test(name)) name = `Frame${name}`;
  return name.slice(0, 40);
}

function buildTsxDocument(componentName: string, sourceType: SourceType, sourceName: string, jsxMarkup: string): string {
  const cleanName = safeText(sourceName, 80).replace(/"/g, "'") || "Untitled frame";
  const markup = indentBlock(jsxMarkup, 6);
  return [
    `// Generated by KreativeCanvas from ${sourceType} source "${cleanName}".`,
    "// Deterministic 5-pass compile: prune, tokens, layout, synthesize, audit.",
    "",
    `export interface ${componentName}Props {`,
    "  className?: string;",
    "}",
    "",
    `export default function ${componentName}({ className = "" }: ${componentName}Props) {`,
    "  return (",
    '    <div className={`w-full ${className}`}>',
    markup,
    "    </div>",
    "  );",
    "}",
    "",
  ].join("\n");
}

function buildHtmlDocument(title: string, markup: string): string {
  const safeTitle = escapeText(safeText(title, 80) || "KreativeCanvas component");
  return [
    "<!doctype html>",
    '<html lang="en">',
    "<head>",
    '<meta charset="utf-8" />',
    '<meta name="viewport" content="width=device-width, initial-scale=1" />',
    `<title>${safeTitle}</title>`,
    '<script src="https://cdn.tailwindcss.com"></script>',
    "<style>",
    "  body { margin: 0; background: #FFFFFF; color: #09090B; font-family: Inter, ui-sans-serif, system-ui, -apple-system, 'Segoe UI', Arial, sans-serif; letter-spacing: -0.011em; -webkit-font-smoothing: antialiased; }",
    "  h1, h2, h3 { letter-spacing: -0.03em; margin: 0; }",
    "  p { margin: 0; }",
    "</style>",
    "</head>",
    '<body class="bg-white">',
    indentBlock(markup, 2),
    "</body>",
    "</html>",
    "",
  ].join("\n");
}

/* ------------------------------------------------------------------ */
/* Pass 5: anti-slop audit                                             */
/* ------------------------------------------------------------------ */

const EMOJI_RE = /[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}\u{2B00}-\u{2BFF}\u{FE0F}\u{200D}]/gu;

function auditText(code: string): string {
  return code
    .replace(/bg-gradient-to-[a-z]+/g, "bg-[#FAFAFA]")
    .replace(/\b(?:from|via|to)-(?:purple|violet|indigo|fuchsia|pink)-\d{2,3}\b/g, "from-[#2563EB]")
    .replace(/\b(?:indigo|purple|violet|fuchsia)-\d{2,3}\b/g, "zinc-500")
    .replace(/\bshadow-2xl\b/g, "shadow-sm")
    .replace(/\brounded-full\b/g, "rounded-md")
    .replace(/\bgradients?\b/gi, "tones")
    .replace(/\b(?:indigo|purple|violet)\b/gi, "cobalt")
    .replace(EMOJI_RE, "");
}

export function compileDesign(extraction: SourceExtraction): CompileOutput {
  const passes: CompilePass[] = [];

  const t1 = Date.now();
  const nodes = pruneNodes(extraction.nodes);
  passes.push({ name: "prune", ms: Date.now() - t1 });

  const t2 = Date.now();
  const tokens = normalizeTokens(extraction.tokens, nodes);
  passes.push({ name: "tokens", ms: Date.now() - t2 });

  const t3 = Date.now();
  const plans = new Map<DesignNode, LayoutPlan>();
  for (const node of collectNodes(nodes)) plans.set(node, planLayout(node));
  passes.push({ name: "layout", ms: Date.now() - t3 });

  const t4 = Date.now();
  const componentName = componentNameFrom(extraction.sourceName);
  const jsxCtx: RenderCtx = { mode: "jsx", plans };
  const htmlCtx: RenderCtx = { mode: "html", plans };
  const jsxMarkup = nodes
    .map((node) => renderTopLevel(node, jsxCtx, 0))
    .filter(Boolean)
    .join("\n");
  const htmlMarkup = nodes
    .map((node) => renderTopLevel(node, htmlCtx, 0))
    .filter(Boolean)
    .join("\n");
  const tsxRaw = buildTsxDocument(componentName, extraction.sourceType, extraction.sourceName, jsxMarkup);
  const htmlRaw = buildHtmlDocument(extraction.sourceName, htmlMarkup);
  passes.push({ name: "synthesize", ms: Date.now() - t4 });

  const t5 = Date.now();
  const tsxCode = auditText(tsxRaw);
  const htmlCode = auditText(htmlRaw);
  const auditedTokens = JSON.parse(auditText(JSON.stringify(tokens))) as DesignTokens;
  passes.push({ name: "audit", ms: Date.now() - t5 });

  return {
    componentName,
    tsxCode,
    htmlCode,
    previewHtml: htmlCode,
    tokens: auditedTokens,
    stats: countStats(nodes),
    passes,
  };
}
