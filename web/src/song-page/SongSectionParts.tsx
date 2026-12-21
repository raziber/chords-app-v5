/**
 * Shared song-section UI elements used by both the song reader and live editor preview
 * so direction indicators and collapsible info blocks stay identical across views.
 */
import type { ReactNode } from "react";

/** Subtle left-to-right chord-reading arrow drawn beside an LTR section title inside an RTL song. */
export function LeftToRightIndicator() {
  return (
    <span
      className="song-section-ltr"
      dir="ltr"
      role="img"
      title="Read chords left to right"
      aria-label="Read chords left to right"
    >
      <svg className="ltr-arrow" viewBox="0 0 12 10" aria-hidden="true">
        <path d="M1.5 5h9M7.25 1.75 10.5 5 7.25 8.25" />
      </svg>
    </span>
  );
}

/**
 * Collapsible pre-section song info block, collapsed by default via native `<details>`.
 * Pass `resetKey` (e.g. active song identity) when navigating between songs should reset
 * the expanded state back to collapsed.
 */
export function SongInfoSection({
  resetKey,
  children,
}: {
  resetKey?: string;
  children: ReactNode;
}) {
  return (
    <section className="song-section song-section--info" aria-label="Song info">
      <details key={resetKey} className="song-info-details">
        <summary className="song-info-summary">
          <span className="song-info-label">Song info</span>
          <span className="song-info-toggle" aria-hidden="true" />
        </summary>
        <div className="song-info-body">{children}</div>
      </details>
    </section>
  );
}
