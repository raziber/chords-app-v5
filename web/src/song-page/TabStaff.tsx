/**
 * Draws a parsed tablature staff with optional chords, lyrics, and repeats.
 *
 * Measures wrap onto multiple responsive staff rows instead of scrolling
 * horizontally; each row repeats its string-label rail, barlines, and aligned
 * chords or synced captions/counts. A single measure wider than the container
 * scales down uniformly via SVG viewBox so the staff never overflows.
 */
import { useEffect, useRef, useState } from "react";
import { displayChordName, tabLabelsForTuning } from "../music";
import { embeddedShapesForChord } from "./songPageUtils";
import type { Chord, ChordShape, Instrument, Line, TabStaffData } from "../types";

const STANDARD_GUITAR_TAB_LABELS = ["e", "B", "G", "D", "A", "E"];

/**
 * Resolves displayed string labels for a parsed tablature staff.
 *
 * When a song tuning resolves to the same string count as the staff, those
 * tuning notes drive the rail and accessible label so alternate tunings are
 * reflected accurately. Otherwise preserves the staff's parsed labels, falling
 * back to standard guitar labels only when a 6-string staff has blank labels.
 */
export function resolveTabStaffLabels(
  staff: TabStaffData,
  tuning?: string,
  instrument: Instrument = "guitar",
): string[] {
  const fromTuning = tabLabelsForTuning(tuning, instrument);
  if (fromTuning.length === staff.strings.length) {
    return fromTuning;
  }
  return staff.strings.map((string, index) => {
    const label = string.label?.trim();
    if (label) return label;
    if (staff.strings.length === STANDARD_GUITAR_TAB_LABELS.length) {
      return STANDARD_GUITAR_TAB_LABELS[index];
    }
    return "";
  });
}

/**
 * Shifts numeric fret marks and parenthesized numeric marks (such as ghost notes)
 * by `steps` semitones while leaving letter and technique marks unchanged.
 *
 * Below-zero frets render as signed negative numbers rather than clamping so
 * exact pitch intervals remain visible relative to the open string.
 */
export function transposeTabMark(text: string, steps: number): string {
  if (steps === 0) return text;
  if (/^\d+$/.test(text)) return String(Number(text) + steps);
  const parenthesized = text.match(/^\((\d+)\)$/);
  if (parenthesized) return `(${Number(parenthesized[1]) + steps})`;
  return text;
}

export type TabMeasure = {
  /** Inclusive start column in staff body coordinates. */
  startColumn: number;
  /** Exclusive end column in staff body coordinates. */
  endColumn: number;
  /** Barline column indices inside this measure (global staff coordinates). */
  bars: number[];
  /** Consecutive barline columns closing this measure, or empty when unclosed. */
  closingBarCluster: number[];
};

export type TabStaffMetrics = {
  colWidth: number;
  rowHeight: number;
  labelWidth: number;
  padX: number;
  padY: number;
  height: number;
};

export type TabDisplayedMark = {
  column: number;
  sourceText: string;
  text: string;
  span: number;
};

export type TabDisplayedString = {
  label: string;
  marks: TabDisplayedMark[];
};

export type TabRowChord = {
  chord: string;
  name: string;
  index: number;
  /** Horizontal offset in unscaled staff body coordinates. */
  x: number;
};

export type TabRowLyricToken = {
  text: string;
  index: number;
  /** Horizontal offset in unscaled staff body coordinates. */
  x: number;
};

export type TabStaffRow = {
  startColumn: number;
  endColumn: number;
  measureCount: number;
  localBars: number[];
  stringEnd: number;
  bodyWidth: number;
  naturalWidth: number;
  scale: number;
  renderedLabelWidth: number;
  renderedBodyWidth: number;
  renderedHeight: number;
  renderedPadY: number;
  renderedRowHeight: number;
  strings: TabDisplayedString[];
  chords: TabRowChord[];
  lyricTokens: TabRowLyricToken[];
};

/** Computes pixel metrics for one tablature staff from the active lyric size. */
export function tabStaffMetrics(staff: TabStaffData, lyricSize: number): TabStaffMetrics {
  const colWidth = Math.max(9, Math.round(lyricSize * 0.72));
  const rowHeight = Math.max(16, Math.round(lyricSize * 1.15));
  const longestLabel = Math.max(2, ...staff.strings.map((string) => string.label.length));
  const labelWidth = Math.max(36, Math.round(longestLabel * lyricSize * 0.9 + 12));
  const padX = 6;
  const padY = 8;
  const height = padY * 2 + staff.strings.length * rowHeight;
  return { colWidth, rowHeight, labelWidth, padX, padY, height };
}

/**
 * Splits a parsed staff's column span into measures delimited by barline clusters.
 * Adjacent barlines (such as `||` or off-by-one ASCII alignment) stay in one cluster,
 * and leading barlines at column 0 stay attached to the first measure.
 */
export function extractTabMeasures(columns: number, bars: number[]): TabMeasure[] {
  const totalColumns = Math.max(columns, 1);
  const sortedBars = [...new Set(bars)]
    .filter((column) => column >= 0 && column < totalColumns)
    .sort((left, right) => left - right);

  const clusters: number[][] = [];
  for (const bar of sortedBars) {
    const previous = clusters[clusters.length - 1];
    if (previous && bar === previous[previous.length - 1] + 1) {
      previous.push(bar);
    } else {
      clusters.push([bar]);
    }
  }

  const measures: TabMeasure[] = [];
  let cursor = 0;
  let pendingBars: number[] = [];

  for (const cluster of clusters) {
    const firstBar = cluster[0];
    const lastBar = cluster[cluster.length - 1];
    if (firstBar === cursor) {
      pendingBars.push(...cluster);
      continue;
    }
    measures.push({
      startColumn: cursor,
      endColumn: lastBar + 1,
      bars: [...pendingBars, ...cluster],
      closingBarCluster: cluster,
    });
    cursor = lastBar + 1;
    pendingBars = [];
  }

  if (cursor < totalColumns) {
    measures.push({
      startColumn: cursor,
      endColumn: totalColumns,
      bars: pendingBars,
      closingBarCluster: [],
    });
  } else if (measures.length === 0) {
    measures.push({
      startColumn: 0,
      endColumn: totalColumns,
      bars: pendingBars,
      closingBarCluster: pendingBars,
    });
  }

  return measures;
}

type RowGeometry = {
  startColumn: number;
  endColumn: number;
  closingBarStart: number;
  measureCount: number;
  localBars: number[];
  stringEnd: number;
  bodyWidth: number;
  naturalWidth: number;
  strings: TabDisplayedString[];
};

function mergeMarklessTrailingTail(measures: TabMeasure[], staff: TabStaffData): TabMeasure[] {
  if (measures.length < 2) return measures;
  const last = measures[measures.length - 1];
  if (last.closingBarCluster.length > 0 || last.endColumn - last.startColumn > 2) {
    return measures;
  }
  const hasMarks = staff.strings.some((string) =>
    string.marks.some((mark) => mark.column >= last.startColumn),
  );
  if (hasMarks) return measures;
  const previous = measures[measures.length - 2];
  return [
    ...measures.slice(0, -2),
    {
      ...previous,
      endColumn: last.endColumn,
      bars: [...previous.bars, ...last.bars],
    },
  ];
}

function buildRowGeometry(
  staff: TabStaffData,
  measures: TabMeasure[],
  steps: number,
  metrics: TabStaffMetrics,
  isFirstRow: boolean,
  isLastRow: boolean,
): RowGeometry {
  const startColumn = measures[0].startColumn;
  const endColumn = measures[measures.length - 1].endColumn;
  const columnCount = Math.max(endColumn - startColumn, 1);
  const localBars = measures.flatMap((measure) => measure.bars).map((bar) => bar - startColumn);
  const lastClosing = measures[measures.length - 1].closingBarCluster;
  const closingBarStart = lastClosing.length > 0 ? lastClosing[0] : endColumn;
  const bodyX = metrics.padX + metrics.labelWidth;
  const barX = (column: number) => bodyX + (column + 0.5) * metrics.colWidth;
  const closingBar =
    columnCount > 0 && localBars.includes(columnCount - 1) ? columnCount - 1 : null;
  const stringEnd =
    closingBar == null ? bodyX + columnCount * metrics.colWidth : barX(closingBar);

  let maxMarkEnd = 0;
  const strings: TabDisplayedString[] = staff.strings.map((string) => {
    let cursor = 0;
    const marks: TabDisplayedMark[] = [];
    for (const mark of string.marks) {
      const inRow =
        (isFirstRow || mark.column >= startColumn) && (isLastRow || mark.column < endColumn);
      if (!inRow) continue;
      const text = transposeTabMark(mark.text, steps);
      const span = Math.max(text.length, 1);
      const localColumn = mark.column - startColumn;
      const column = steps === 0 ? localColumn : Math.max(localColumn, cursor);
      cursor = column + span;
      maxMarkEnd = Math.max(maxMarkEnd, bodyX + cursor * metrics.colWidth);
      marks.push({ column, sourceText: mark.text, text, span });
    }
    return { label: string.label, marks };
  });

  const naturalWidth =
    (steps === 0 ? stringEnd : Math.max(stringEnd, maxMarkEnd)) + metrics.padX;
  const bodyWidth = naturalWidth - metrics.labelWidth;

  return {
    startColumn,
    endColumn,
    closingBarStart,
    measureCount: measures.length,
    localBars,
    stringEnd,
    bodyWidth,
    naturalWidth,
    strings,
  };
}

function assignColumnToRow(
  column: number,
  rows: Pick<RowGeometry, "startColumn" | "endColumn" | "closingBarStart">[],
  moveBarlineToNext: boolean,
): { rowIndex: number; localColumn: number } {
  if (rows.length <= 1) {
    return { rowIndex: 0, localColumn: column - (rows[0]?.startColumn ?? 0) };
  }
  if (column < rows[0].startColumn) {
    return { rowIndex: 0, localColumn: column - rows[0].startColumn };
  }
  for (let rowIndex = 0; rowIndex < rows.length; rowIndex += 1) {
    const row = rows[rowIndex];
    const isLast = rowIndex === rows.length - 1;
    const splitBoundary = !isLast && moveBarlineToNext ? row.closingBarStart : row.endColumn;
    if (column < splitBoundary) {
      return { rowIndex, localColumn: column - row.startColumn };
    }
    if (!isLast && moveBarlineToNext && column >= row.closingBarStart && column < row.endColumn) {
      return { rowIndex: rowIndex + 1, localColumn: 0 };
    }
  }
  const lastIndex = rows.length - 1;
  return { rowIndex: lastIndex, localColumn: column - rows[lastIndex].startColumn };
}

function clampOffset(rawX: number, bodyWidth: number, padX: number): number {
  return Math.min(Math.max(0, rawX), Math.max(0, bodyWidth - padX));
}

/**
 * Groups a staff's measures into responsive rows that fit `availableWidth` without
 * horizontal scrolling, preserving per-slot spacing while wrapping bars first and
 * scaling down only when a single measure exceeds the container width.
 */
export function layoutTabStaff({
  staff,
  chords = [],
  lyrics,
  steps,
  lyricSize,
  availableWidth,
}: {
  staff: TabStaffData;
  chords?: Chord[];
  lyrics?: Line["lyrics"];
  steps: number;
  lyricSize: number;
  availableWidth?: number;
}): { metrics: TabStaffMetrics; rows: TabStaffRow[] } {
  const metrics = tabStaffMetrics(staff, lyricSize);
  const measures = mergeMarklessTrailingTail(
    extractTabMeasures(staff.columns, staff.bars),
    staff,
  );
  const limit = availableWidth !== undefined && availableWidth > 0 ? availableWidth : undefined;

  const measureGroups: TabMeasure[][] = [];
  if (limit === undefined || measures.length <= 1) {
    measureGroups.push(measures);
  } else {
    let current: TabMeasure[] = [measures[0]];
    for (let index = 1; index < measures.length; index += 1) {
      const candidate = [...current, measures[index]];
      const isFirst = measureGroups.length === 0;
      const isLast = index === measures.length - 1;
      const geometry = buildRowGeometry(staff, candidate, steps, metrics, isFirst, isLast);
      if (geometry.naturalWidth <= limit) {
        current = candidate;
      } else {
        measureGroups.push(current);
        current = [measures[index]];
      }
    }
    measureGroups.push(current);
  }

  const geometries = measureGroups.map((group, rowIndex) =>
    buildRowGeometry(
      staff,
      group,
      steps,
      metrics,
      rowIndex === 0,
      rowIndex === measureGroups.length - 1,
    ),
  );

  const rowChords: TabRowChord[][] = geometries.map(() => []);
  chords.forEach((chord, index) => {
    const column = chord.position - staff.prefix;
    const { rowIndex, localColumn } = assignColumnToRow(column, geometries, true);
    const geometry = geometries[rowIndex];
    const x = clampOffset(
      metrics.padX + localColumn * metrics.colWidth,
      geometry.bodyWidth,
      metrics.padX,
    );
    rowChords[rowIndex].push({
      chord: chord.chord,
      name: displayChordName(chord.chord, steps),
      index,
      x,
    });
  });

  const rowLyricTokens: TabRowLyricToken[][] = geometries.map(() => []);
  if (lyrics?.synced && lyrics.tokens?.length) {
    lyrics.tokens.forEach((token, index) => {
      const { rowIndex, localColumn } = assignColumnToRow(
        token.column,
        geometries,
        token.text !== "|",
      );
      const geometry = geometries[rowIndex];
      const x = clampOffset(
        metrics.padX + localColumn * metrics.colWidth,
        geometry.bodyWidth,
        metrics.padX,
      );
      rowLyricTokens[rowIndex].push({
        text: token.text,
        index,
        x,
      });
    });
  }

  const rows: TabStaffRow[] = geometries.map((geometry, rowIndex) => {
    let scale = 1;
    let renderedLabelWidth = metrics.labelWidth;
    if (limit !== undefined && geometry.naturalWidth > limit) {
      const availableBodyWidth = limit - metrics.labelWidth;
      if (availableBodyWidth >= 24) {
        scale = availableBodyWidth / geometry.bodyWidth;
      } else {
        scale = limit / geometry.naturalWidth;
        renderedLabelWidth = metrics.labelWidth * scale;
      }
    }
    return {
      startColumn: geometry.startColumn,
      endColumn: geometry.endColumn,
      measureCount: geometry.measureCount,
      localBars: geometry.localBars,
      stringEnd: geometry.stringEnd,
      bodyWidth: geometry.bodyWidth,
      naturalWidth: geometry.naturalWidth,
      scale,
      renderedLabelWidth,
      renderedBodyWidth: geometry.bodyWidth * scale,
      renderedHeight: metrics.height * scale,
      renderedPadY: metrics.padY * scale,
      renderedRowHeight: metrics.rowHeight * scale,
      strings: geometry.strings,
      chords: rowChords[rowIndex],
      lyricTokens: rowLyricTokens[rowIndex],
    };
  });

  return { metrics, rows };
}

export function TabStaff({
  line,
  steps,
  shapes,
  choose,
  lyricSize,
  chordSize,
  availableWidth,
  tuning,
  instrument,
}: {
  line: Line;
  steps: number;
  shapes?: Record<string, ChordShape[]>;
  choose: (name: string, data: ChordShape[]) => void;
  lyricSize: number;
  chordSize: number;
  /** Optional width override in pixels; when omitted, measures the staff container via ResizeObserver. */
  availableWidth?: number;
  /** Optional song tuning used to derive string labels when matching the staff string count. */
  tuning?: string;
  /** Optional instrument for resolving instrument-specific tuning presets. */
  instrument?: Instrument;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [measuredWidth, setMeasuredWidth] = useState(0);
  const staff = line.staff;
  const hasStaff = Boolean(staff?.strings.length);

  useEffect(() => {
    if (!hasStaff || availableWidth !== undefined) return;
    const element = containerRef.current;
    if (!element) return;
    const applyWidth = (next: number) => {
      const rounded = Math.floor(next);
      if (rounded > 0) setMeasuredWidth((current) => (current === rounded ? current : rounded));
    };
    applyWidth(element.clientWidth);
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver((entries) => {
      const entry = entries[0];
      applyWidth(entry ? entry.contentRect.width : element.clientWidth);
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [availableWidth, hasStaff]);

  if (!staff?.strings.length) {
    return <pre className="tab">{(line.lines ?? [line.text ?? ""]).join("\n")}</pre>;
  }

  const displayLabels = resolveTabStaffLabels(staff, tuning, instrument);
  const effectiveStaff: TabStaffData =
    displayLabels.length === staff.labels.length &&
    displayLabels.every((label, index) => label === staff.labels[index] && label === staff.strings[index]?.label)
      ? staff
      : {
          ...staff,
          labels: displayLabels,
          strings: staff.strings.map((string, index) => ({
            ...string,
            label: displayLabels[index] ?? string.label,
          })),
        };

  const effectiveWidth =
    availableWidth !== undefined && availableWidth > 0
      ? availableWidth
      : measuredWidth > 0
        ? measuredWidth
        : undefined;

  const { metrics, rows } = layoutTabStaff({
    staff: effectiveStaff,
    chords: line.chords,
    lyrics: line.lyrics,
    steps,
    lyricSize,
    availableWidth: effectiveWidth,
  });

  const bodyX = metrics.padX + metrics.labelWidth;
  const stringY = (index: number) => metrics.padY + index * metrics.rowHeight + metrics.rowHeight / 2;
  const barX = (column: number) => bodyX + (column + 0.5) * metrics.colWidth;
  const markX = (column: number, span: number) => bodyX + (column + span / 2) * metrics.colWidth;

  const unsyncedLyrics =
    line.lyrics && (!line.lyrics.synced || !line.lyrics.tokens?.length) ? line.lyrics : null;
  const syncedPlacement =
    line.lyrics?.synced && line.lyrics.tokens?.length ? line.lyrics.placement : null;

  return (
    <div
      ref={containerRef}
      className="tab tab-staff"
      style={{ ["--tab-font-size" as string]: `${lyricSize}px` }}
    >
      {unsyncedLyrics?.placement === "above" ? (
        <div style={{ marginLeft: metrics.labelWidth }}>
          <p className="tab-caption">{unsyncedLyrics.text}</p>
        </div>
      ) : null}
      <div className="tab-rows">
        {rows.map((row, rowIndex) => {
          const ariaLabel =
            rows.length === 1
              ? `Tablature, ${effectiveStaff.labels.join(" ")}`
              : `Tablature, ${effectiveStaff.labels.join(" ")}, row ${rowIndex + 1} of ${rows.length}`;
          const rowChordSize = row.scale < 1 ? Math.max(10, chordSize * row.scale) : chordSize;
          return (
            <div className="tab-layout" key={`${row.startColumn}-${row.endColumn}`}>
              {row.chords.length > 0 ? (
                <div
                  className="chords tab-chords"
                  style={{ height: rowChordSize, marginLeft: row.renderedLabelWidth }}
                >
                  {row.chords.map((chord) => (
                    <button
                      key={`${chord.chord}-${chord.index}`}
                      dir="ltr"
                      style={{ left: `${chord.x * row.scale}px`, fontSize: rowChordSize }}
                      onClick={() =>
                        choose(chord.name, embeddedShapesForChord(shapes, chord.chord, steps))
                      }
                    >
                      {chord.name}
                    </button>
                  ))}
                </div>
              ) : null}
              {syncedPlacement === "above" && row.lyricTokens.length > 0 ? (
                <div style={{ marginLeft: row.renderedLabelWidth }}>
                  <TabSyncedLyrics
                    tokens={row.lyricTokens}
                    scale={row.scale}
                    lyricSize={lyricSize}
                  />
                </div>
              ) : null}
              <div className="tab-staff-row">
                <div
                  className="tab-label-rail"
                  style={{
                    width: row.renderedLabelWidth,
                    height: row.renderedHeight,
                    paddingTop: row.renderedPadY,
                    paddingBottom: row.renderedPadY,
                    ...(row.scale < 1
                      ? { fontSize: `${Math.max(8, lyricSize * 0.78 * row.scale)}px` }
                      : {}),
                  }}
                  aria-hidden="true"
                >
                  {effectiveStaff.strings.map((string, index) => (
                    <span key={`${string.label}-${index}`} style={{ height: row.renderedRowHeight }}>
                      {string.label}
                    </span>
                  ))}
                </div>
                <svg
                  className="tab-svg"
                  viewBox={`${metrics.labelWidth} 0 ${row.bodyWidth} ${metrics.height}`}
                  width={row.renderedBodyWidth}
                  height={row.renderedHeight}
                  role="img"
                  aria-label={ariaLabel}
                >
                  {row.strings.map((string, index) => {
                    const y = stringY(index);
                    return (
                      <g key={`${string.label}-${index}`}>
                        <line className="tab-string" x1={bodyX} y1={y} x2={row.stringEnd} y2={y} />
                        {string.marks.map((mark, markIndex) => {
                          const x = markX(mark.column, mark.span);
                          return (
                            <g key={`${mark.sourceText}-${markIndex}`}>
                              <rect
                                className="tab-mark-bg"
                                x={x - (mark.span * metrics.colWidth) / 2}
                                y={y - metrics.rowHeight * 0.38}
                                width={mark.span * metrics.colWidth}
                                height={metrics.rowHeight * 0.76}
                                rx={3}
                              />
                              <text
                                className="tab-mark"
                                x={x}
                                y={y}
                                dominantBaseline="central"
                                textAnchor="middle"
                              >
                                {mark.text}
                              </text>
                            </g>
                          );
                        })}
                      </g>
                    );
                  })}
                  {row.localBars.map((bar) => (
                    <line
                      key={`bar-${bar}`}
                      className="tab-bar"
                      x1={barX(bar)}
                      y1={stringY(0)}
                      x2={barX(bar)}
                      y2={stringY(effectiveStaff.strings.length - 1)}
                    />
                  ))}
                </svg>
              </div>
              {syncedPlacement === "below" && row.lyricTokens.length > 0 ? (
                <div style={{ marginLeft: row.renderedLabelWidth }}>
                  <TabSyncedLyrics
                    tokens={row.lyricTokens}
                    scale={row.scale}
                    lyricSize={lyricSize}
                  />
                </div>
              ) : null}
            </div>
          );
        })}
      </div>
      {unsyncedLyrics?.placement === "below" ? (
        <div style={{ marginLeft: metrics.labelWidth }}>
          <p className="tab-caption">{unsyncedLyrics.text}</p>
        </div>
      ) : null}
      {line.repeat ? <span className="tab-repeat">{line.repeat}</span> : null}
    </div>
  );
}

function TabSyncedLyrics({
  tokens,
  scale,
  lyricSize,
}: {
  tokens: TabRowLyricToken[];
  scale: number;
  lyricSize: number;
}) {
  const scaledStyle =
    scale < 1
      ? {
          fontSize: `${Math.max(9, lyricSize * scale)}px`,
          height: `${Math.max(9, lyricSize * scale)}px`,
        }
      : undefined;
  return (
    <div className="tab-lyrics" style={scaledStyle}>
      {tokens.map((token) => (
        <span key={`${token.text}-${token.index}`} style={{ left: `${token.x * scale}px` }}>
          {token.text}
        </span>
      ))}
    </div>
  );
}
