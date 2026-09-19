/** Shared tuning-fork symbol for tuner entry points and controls. */
export function TuningForkIcon({ className }: { className?: string }) {
  return <svg className={className} width="22" height="22" viewBox="0 0 28 28" aria-hidden="true" focusable="false">
    <g transform="rotate(-45 14 14)" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
      <path d="M8 3v7.5a6 6 0 0 0 12 0V3" />
      <path d="M14 16.5V23" />
      <circle cx="14" cy="25" r="2" />
    </g>
  </svg>;
}
