/** Draws a parsed tablature staff with optional chords, lyrics, and repeats. */
import { transposeChord } from "../music";
import { embeddedShapesForChord } from "./songPageUtils";
import type { ChordShape, Line } from "../types";

export function TabStaff({
  line,
  steps,
  shapes,
  choose,
  lyricSize,
  chordSize,
}: {
  line: Line;
  steps: number;
  shapes?: Record<string, ChordShape[]>;
  choose: (name: string, data: ChordShape[]) => void;
  lyricSize: number;
  chordSize: number;
}) {
  const staff = line.staff;
  if (!staff?.strings.length) {
    return <pre className="tab">{(line.lines ?? [line.text ?? ""]).join("\n")}</pre>;
  }

  const colWidth = Math.max(9, Math.round(lyricSize * 0.72));
  const rowHeight = Math.max(16, Math.round(lyricSize * 1.15));
  const longestLabel = Math.max(2, ...staff.strings.map((string) => string.label.length));
  const labelWidth = Math.max(36, Math.round(longestLabel * lyricSize * 0.9 + 12));
  const padX = 6;
  const padY = 8;
  const height = padY * 2 + staff.strings.length * rowHeight;
  const bodyX = padX + labelWidth;
  const chords = line.chords ?? [];
  const names = chords.map((chord) => transposeChord(chord.chord, steps));
  const stringY = (index: number) => padY + index * rowHeight + rowHeight / 2;
  const barX = (column: number) => bodyX + (column + 0.5) * colWidth;
  const closingBar = staff.columns > 0 && staff.bars.includes(staff.columns - 1) ? staff.columns - 1 : null;
  const stringEnd = closingBar == null ? bodyX + Math.max(staff.columns, 1) * colWidth : barX(closingBar);
  const width = stringEnd + padX;

  const markX = (column: number, length: number) => bodyX + (column + length / 2) * colWidth;
  const sourceX = (position: number) => bodyX + (position - staff.prefix) * colWidth;

  const bodyWidth = width - labelWidth;
  return (
    <div className="tab tab-staff" style={{ ["--tab-font-size" as string]: `${lyricSize}px` }}>
      <div className="tab-scroll">
        <div className="tab-layout" style={{ minWidth: width }}>
          {chords.length ? (
            <div className="chords tab-chords" style={{ height: chordSize, marginLeft: labelWidth }}>
              {chords.map((chord, index) => (
                <button
                  key={`${chord.chord}-${index}`}
                  dir="ltr"
                  style={{ left: `${Math.max(0, sourceX(chord.position) - labelWidth)}px`, fontSize: chordSize }}
                  onClick={() => choose(names[index], embeddedShapesForChord(shapes, chord.chord, steps))}
                >
                  {names[index]}
                </button>
              ))}
            </div>
          ) : null}
          {line.lyrics?.placement === "above" ? (
            <div style={{ marginLeft: labelWidth }}>
              <TabCaption lyrics={line.lyrics} sourceX={(position) => sourceX(position) - labelWidth} colWidth={colWidth} prefix={staff.prefix} />
            </div>
          ) : null}
          <div className="tab-staff-row">
            <div className="tab-label-rail" style={{ width: labelWidth, height, paddingTop: padY, paddingBottom: padY }} aria-hidden="true">
              {staff.strings.map((string, index) => (
                <span key={`${string.label}-${index}`} style={{ height: rowHeight }}>{string.label}</span>
              ))}
            </div>
            <svg
              className="tab-svg"
              viewBox={`${labelWidth} 0 ${bodyWidth} ${height}`}
              width={bodyWidth}
              height={height}
              role="img"
              aria-label={`Tablature, ${staff.labels.join(" ")}`}
            >
              {staff.strings.map((string, index) => {
                const y = stringY(index);
                return (
                  <g key={`${string.label}-${index}`}>
                    <line className="tab-string" x1={bodyX} y1={y} x2={stringEnd} y2={y} />
                    {string.marks.map((mark, markIndex) => {
                      const span = Math.max(mark.text.length, 1);
                      const x = markX(mark.column, span);
                      return (
                        <g key={`${mark.text}-${markIndex}`}>
                          <rect
                            className="tab-mark-bg"
                            x={x - (span * colWidth) / 2}
                            y={y - rowHeight * 0.38}
                            width={span * colWidth}
                            height={rowHeight * 0.76}
                            rx={3}
                          />
                          <text className="tab-mark" x={x} y={y} dominantBaseline="central" textAnchor="middle">
                            {mark.text}
                          </text>
                        </g>
                      );
                    })}
                  </g>
                );
              })}
              {staff.bars.map((bar) => (
                <line
                  key={`bar-${bar}`}
                  className="tab-bar"
                  x1={barX(bar)}
                  y1={stringY(0)}
                  x2={barX(bar)}
                  y2={stringY(staff.strings.length - 1)}
                />
              ))}
            </svg>
          </div>
          {line.lyrics?.placement === "below" ? (
            <div style={{ marginLeft: labelWidth }}>
              <TabCaption lyrics={line.lyrics} sourceX={(position) => sourceX(position) - labelWidth} colWidth={colWidth} prefix={staff.prefix} />
            </div>
          ) : null}
        </div>
      </div>
      {line.repeat ? <span className="tab-repeat">{line.repeat}</span> : null}
    </div>
  );
}

function TabCaption({
  lyrics,
  sourceX,
  colWidth,
  prefix,
}: {
  lyrics: NonNullable<Line["lyrics"]>;
  sourceX: (position: number) => number;
  colWidth: number;
  prefix: number;
}) {
  if (!lyrics.synced || !lyrics.tokens?.length) return <p className="tab-caption">{lyrics.text}</p>;
  return (
    <div className="tab-lyrics">
      {lyrics.tokens.map((token, index) => (
        <span key={`${token.text}-${index}`} style={{ left: `${Math.max(0, sourceX(token.column + prefix))}px` }}>
          {token.text}
        </span>
      ))}
    </div>
  );
}
