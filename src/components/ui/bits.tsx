"use client";

/** The way out of a screen, top left: clicked with the mouse, or B/Circle on a controller (so it is never selected). */
export function Back({ onClick, className = "" }: { onClick: () => void; className?: string }) {
  return (
    <button type="button" data-pad="back skip" onClick={onClick} className={`bg-white/10 px-4 py-2 font-ui text-lg leading-tight font-semibold text-white/85 transition hover:bg-white/20 hover:text-white ${className}`}>
      Back
    </button>
  );
}

/** Not unlocked yet. */
export function Lock() {
  return (
    <svg viewBox="0 0 16 16" role="img" aria-label="Locked" className="mr-1 inline-block h-[0.95em] w-[0.95em] align-[-0.08em]" fill="currentColor">
      <path d="M4.6 7V5a3.4 3.4 0 0 1 6.8 0v2H13v7.5H3V7Zm1.7 0h3.4V5a1.7 1.7 0 0 0-3.4 0Z" />
    </svg>
  );
}
