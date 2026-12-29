"use client";

export interface SandboxPreviewProps {
  html: string | null;
  width: number;
  grid: boolean;
  title?: string;
}

export function SandboxPreview({ html, width, grid, title }: SandboxPreviewProps) {
  if (!html) {
    return (
      <div className="flex h-[720px] flex-col items-center justify-center gap-2 rounded-lg border border-dashed border-line bg-white px-6 text-center">
        <p className="text-sm font-medium text-ink">Nothing compiled yet</p>
        <p className="max-w-sm text-[12.5px] leading-relaxed text-muted">
          Pick a Figma frame or a Canva design in the source browser on the left. KreativeCanvas compiles it and
          renders the sandboxed preview here.
        </p>
      </div>
    );
  }

  return (
    <div className="overflow-auto rounded-lg border border-line bg-paper p-3">
      <div className="relative mx-auto bg-white shadow-pop" style={{ width }}>
        {grid && <div className="pointer-events-none absolute inset-0 z-10 grid-overlay" />}
        <iframe
          title={title ?? "Compiled preview"}
          srcDoc={html}
          sandbox="allow-scripts allow-same-origin allow-popups"
          className="block h-[720px] w-full border-0 bg-white"
          style={{ width }}
        />
      </div>
    </div>
  );
}
