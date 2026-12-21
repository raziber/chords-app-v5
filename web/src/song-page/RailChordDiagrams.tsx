/**
 * Compact 2-column grid of inline expanded chord diagram cards in the wide-desktop right rail.
 *
 * Cards always occupy one half-rail grid track (including when only a single chord is expanded)
 * so expanding or collapsing neighbors never resizes or shifts already-visible diagrams.
 */
import { CloseIcon } from "../icons";
import { ChordDiagram } from "./ChordShapeModal";
import { chordShapeDisplay } from "./songPageUtils";
import { clampShapeIndex, type ExpandedRailChord } from "./railExpandedChords";

export function RailChordDiagrams({
  chords,
  onSelectVariant,
  onCollapse,
}: {
  chords: ExpandedRailChord[];
  onSelectVariant: (name: string, index: number) => void;
  onCollapse: (name: string) => void;
}) {
  if (chords.length === 0) return null;
  return (
    <section className="rail-chord-cards" aria-label="Expanded chord diagrams">
      {chords.map((entry) => {
        const activeIndex = clampShapeIndex(entry.index, entry.data.length);
        const shape = entry.data[activeIndex];
        const display = shape ? chordShapeDisplay(shape) : undefined;
        const fullName = shape?.name && shape.name !== entry.name ? shape.name : undefined;
        return (
          <article
            key={entry.name}
            className="rail-chord-card"
            aria-label={`${entry.name} chord diagram`}
          >
            <div className="rail-chord-card-head">
              <h3 title={fullName ? `${entry.name} — ${fullName}` : entry.name}>{entry.name}</h3>
              <button
                type="button"
                className="rail-chord-card-close"
                aria-label={`Collapse ${entry.name} chord`}
                title={`Collapse ${entry.name}`}
                onClick={() => onCollapse(entry.name)}
              >
                <CloseIcon />
              </button>
            </div>
            <div className="rail-chord-diagram">
              {display ? (
                <ChordDiagram title={entry.name} display={display} compact />
              ) : (
                <small className="rail-chord-empty">
                  {entry.loading ? "Loading positions…" : "No fingering available."}
                </small>
              )}
            </div>
            <div className="rail-chord-picker">
              <button
                type="button"
                onClick={() => onSelectVariant(entry.name, (activeIndex - 1 + entry.data.length) % entry.data.length)}
                disabled={entry.data.length <= 1}
                aria-label={`Previous ${entry.name} shape`}
              >
                ‹
              </button>
              <span>
                {entry.data.length ? activeIndex + 1 : 0}/{entry.data.length}
              </span>
              <button
                type="button"
                onClick={() =>
                  onSelectVariant(entry.name, (activeIndex + 1) % entry.data.length)
                }
                disabled={entry.data.length <= 1}
                aria-label={`Next ${entry.name} shape`}
              >
                ›
              </button>
            </div>
            {entry.loading && entry.data.length > 0 && (
              <small className="chord-shape-status" role="status">
                Loading more…
              </small>
            )}
          </article>
        );
      })}
    </section>
  );
}
