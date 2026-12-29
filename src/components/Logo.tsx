import Link from "next/link";

/** Wireframe grid mark: outer frame, offset rule lines and a solid cell. */
export function CanvasMark({ className = "h-[18px] w-[18px]" }: { className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" className={className} aria-hidden="true">
      <rect x="3.25" y="3.25" width="17.5" height="17.5" stroke="currentColor" strokeWidth="1.5" />
      <path d="M3.25 9.5h17.5M9.5 3.25v17.5" stroke="currentColor" strokeWidth="1.5" />
      <rect x="9.5" y="9.5" width="11.25" height="11.25" fill="currentColor" />
    </svg>
  );
}

export function Logo() {
  return (
    <Link href="/" className="inline-flex items-center gap-2" aria-label="KreativeCanvas home">
      <CanvasMark className="h-[17px] w-[17px] shrink-0 text-ink" />
      <span className="text-[16px] font-semibold leading-none tracking-tightest text-ink">KreativeCanvas</span>
    </Link>
  );
}
