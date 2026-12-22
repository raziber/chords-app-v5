import { CloseButton } from '../SharedUI';
import { DialogBackdrop } from '../DialogBackdrop';
/** Chord shape picker and fretboard diagram. */
import { displayChordName } from "../music";
import { chordShapeDisplay, type ChordShapeDisplay } from "./songPageUtils";
import type { ChordShape } from "../types";

export function ShapeModal({
  title,
  shapes,
  index,
  loading = false,
  select,
  close,
}: {
  title: string;
  shapes: ChordShape[];
  index: number;
  loading?: boolean;
  select: (index: number) => void;
  close: () => void;
}) {
  const displayTitle = displayChordName(title);
  const safeIndex = shapes.length ? Math.max(0, Math.min(index, shapes.length - 1)) : 0;
  const shape = shapes[safeIndex];
  const display = shape ? chordShapeDisplay(shape) : undefined;
  const shapeName = shape?.name?.trim();
  const fullName =
    shapeName && shapeName.toLowerCase() !== displayTitle.trim().toLowerCase()
      ? shapeName
      : undefined;
  return (
    <DialogBackdrop close={close}>
      <div
        className="modal chord-sheet"
        role="dialog"
        aria-modal="true"
        aria-label={`${displayTitle} chord shape`}
        onClick={(event) => event.stopPropagation()}
      >
        <CloseButton onClick={close} label="Close" />
        <p>CHORD</p>
        <h2>{displayTitle}</h2>
        {fullName && <small className="chord-full-name">{fullName}</small>}
        <div className="chord-diagram-slot" aria-busy={loading && !display ? true : undefined}>
          {display ? (
            <ChordDiagram title={displayTitle} display={display} />
          ) : loading ? (
            <div className="chord-diagram-placeholder" aria-hidden="true" />
          ) : (
            <small>No fingering was supplied for this chord.</small>
          )}
        </div>
        <div className="shape-picker">
          <button
            type="button"
            onClick={() => select((safeIndex - 1 + shapes.length) % shapes.length)}
            disabled={shapes.length <= 1}
            aria-label="Previous shape"
          >
            ‹
          </button>
          <span>
            {shapes.length ? safeIndex + 1 : 0} / {shapes.length}
          </span>
          <button
            type="button"
            onClick={() => select((safeIndex + 1) % shapes.length)}
            disabled={shapes.length <= 1}
            aria-label="Next shape"
          >
            ›
          </button>
        </div>
      </div>
    </DialogBackdrop>
  );
}

/**
 * Fretboard SVG diagram shared by the chord modal and compact right-rail cards.
 * `compact` tightens the viewBox margins and enlarges dots/labels so finger numbers
 * and fret markers stay legible when rendered inside narrow half-rail cards.
 */
export function ChordDiagram({
  title,
  display,
  compact = false,
}: {
  title: string;
  display: ChordShapeDisplay;
  compact?: boolean;
}) {
  const width = compact ? 194 : 240,
    left = compact ? 42 : 45,
    right = compact ? 172 : 195,
    top = compact ? 28 : 38,
    gap = compact ? 28 : 36,
    bottom = compact ? 10 : 18,
    dotRadius = compact ? 11.5 : 10,
    markerY = compact ? 18 : 22,
    fingerOffsetY = compact ? 5.5 : 4,
    baseFretOffsetX = compact ? 14 : 13,
    baseFretOffsetY = compact ? 19 : gap * 0.65,
    stringGap = display.frets.length > 1 ? (right - left) / (display.frets.length - 1) : 0;
  const height = top + display.fretCount * gap + bottom;
  const x = (string: number) => left + string * stringGap;
  const hasBarre = (string: number, fret: number) =>
    display.barres.some(
      (barre) => barre.fret === fret && string >= barre.startString && string <= barre.endString,
    );
  return (
    <svg
      className={compact ? "diagram diagram--compact" : "diagram"}
      viewBox={`0 0 ${width} ${height}`}
      role="img"
      aria-label={`Fret diagram for ${title}`}
    >
      {Array.from({ length: display.fretCount + 1 }, (_, fret) => (
        <line
          key={`f${fret}`}
          className={fret === 0 && display.baseFret === 1 ? "nut" : "fret"}
          x1={left}
          x2={right}
          y1={top + fret * gap}
          y2={top + fret * gap}
        />
      ))}
      {display.frets.map((_, string) => (
        <line
          key={`s${string}`}
          className="string"
          x1={x(string)}
          x2={x(string)}
          y1={top}
          y2={top + display.fretCount * gap}
        />
      ))}
      {display.baseFret > 1 && (
        <text className="base-fret" x={left - baseFretOffsetX} y={top + baseFretOffsetY}>
          {display.baseFret}fr
        </text>
      )}
      {display.barres.map((barre, i) => (
        <line
          key={`b${i}`}
          className="barre"
          x1={x(barre.startString)}
          x2={x(barre.endString)}
          y1={top + (barre.fret - 0.5) * gap}
          y2={top + (barre.fret - 0.5) * gap}
        />
      ))}
      {display.frets.map((fret, string) =>
        fret <= 0 ? (
          <text key={`m${string}`} className="marker" x={x(string)} y={markerY}>
            {fret === 0 ? "○" : "×"}
          </text>
        ) : (
          !hasBarre(string, fret) && (
            <g key={`d${string}`}>
              <circle
                className="finger-dot"
                cx={x(string)}
                cy={top + (fret - 0.5) * gap}
                r={dotRadius}
              />
              {display.fingers[string] > 0 && (
                <text
                  className="finger-number"
                  x={x(string)}
                  y={top + (fret - 0.5) * gap + fingerOffsetY}
                >
                  {display.fingers[string]}
                </text>
              )}
            </g>
          )
        ),
      )}
    </svg>
  );
}
