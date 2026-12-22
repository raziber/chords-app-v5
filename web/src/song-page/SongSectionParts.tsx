/**
 * Shared song-section UI elements used by both the song reader and live editor preview
 * so direction indicators and collapsible info blocks stay identical across views.
 */
import type { ReactNode } from "react";
import type { SectionDirection } from "../types";

/** Compact directional arrow glyph used by section headings and editor controls. */
export function DirectionArrow({ direction }: { direction: SectionDirection }) {
  const isLtr = direction === "ltr";
  return (
    <svg
      className={isLtr ? "ltr-arrow" : "rtl-arrow"}
      viewBox="0 0 12 10"
      aria-hidden="true"
    >
      <path
        d={
          isLtr
            ? "M1.5 5h9M7.25 1.75 10.5 5 7.25 8.25"
            : "M10.5 5h-9M4.75 1.75 1.5 5 4.75 8.25"
        }
      />
    </svg>
  );
}

/**
 * Subtle chord-reading direction arrow drawn beside a section title when the
 * section's chord direction differs from the song's overall reading direction.
 */
export function SectionDirectionIndicator({ direction }: { direction: SectionDirection }) {
  const isLtr = direction === "ltr";
  const label = isLtr ? "Read chords left to right" : "Read chords right to left";
  return (
    <span
      className={isLtr ? "song-section-ltr" : "song-section-rtl"}
      dir="ltr"
      role="img"
      title={label}
      aria-label={label}
    >
      <DirectionArrow direction={direction} />
    </span>
  );
}

/** Subtle left-to-right chord-reading arrow drawn beside an LTR section title inside an RTL song. */
export function LeftToRightIndicator() {
  return <SectionDirectionIndicator direction="ltr" />;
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
