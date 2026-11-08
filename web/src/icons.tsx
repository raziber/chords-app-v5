/** Shared decorative interface icons. Controls provide their accessible labels. */
export function SettingsIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 1.8, strokeLinecap: 'round', strokeLinejoin: 'round' }}><circle cx="12" cy="12" r="3"/><path d="M10 2.5h4l.6 2.3 1.7.7 2.1-1.2 2.8 2.8-1.2 2.1.7 1.7 2.3.6v4l-2.3.6-.7 1.7 1.2 2.1-2.8 2.8-2.1-1.2-1.7.7L14 24h-4l-.6-2.3-1.7-.7-2.1 1.2-2.8-2.8L4 17.3l-.7-1.7L1 15v-4l2.3-.6.7-1.7-1.2-2.1 2.8-2.8 2.1 1.2 1.7-.7Z" transform="translate(.5 0) scale(.96)"/></svg>; }
export function SearchIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" style={{ fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }}><circle cx="11" cy="11" r="7"/><path d="m16 16 4 4"/></svg>; }
export function FilterIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg>; }
export function MoreIcon() { return <svg aria-hidden="true" width="24" height="24" viewBox="0 0 24 24" fill="currentColor"><circle cx="12" cy="5" r="1.6"/><circle cx="12" cy="12" r="1.6"/><circle cx="12" cy="19" r="1.6"/></svg>; }
export function ResetIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 11a8 8 0 1 1 2.3 5.7M4 5v6h6" /></svg>; }
export function UpIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 20V5m-5 5 5-5 5 5" /></svg>; }
export function DownIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 4v15m-5-5 5 5 5-5" /></svg>; }
export function NextIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M16 5h2v14h-2zM6 5l9 7-9 7z" /></svg>; }
export function QueueFilledIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" style={{ fill: "currentColor", stroke: "none" }}><path d="M3 5h18v2H3zm0 5h18v2H3zm0 5h11v2H3zm13-1 5 3-5 3z" /></svg>; }
export function PreviousIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M6 5h2v14H6zM18 5v14L9 12z" /></svg>; }
export function PlusIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M12 5v14M5 12h14" /></svg>; }
export function HeartIcon({ filled = true }: { filled?: boolean }) { return <svg viewBox="0 0 24 24" aria-hidden="true" style={{ fill: filled ? "currentColor" : "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }}><path d="M20.8 4.8a5.5 5.5 0 0 0-7.8 0L12 5.9l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8L12 21l8.8-8.4a5.5 5.5 0 0 0 0-7.8Z" /></svg>; }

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

export function BackIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round', strokeLinejoin: 'round' }}><path d="m15 5-7 7 7 7" /></svg>; }
export function CloseIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" style={{ fill: 'none', stroke: 'currentColor', strokeWidth: 2, strokeLinecap: 'round' }}><path d="M5 5l14 14M19 5 5 19" /></svg>; }

export function ForwardIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" style={{ fill: "none", stroke: "currentColor", strokeWidth: 2, strokeLinecap: "round", strokeLinejoin: "round" }}><path d="m9 5 7 7-7 7" /></svg>; }
