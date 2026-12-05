/**
 * Chord placement projected from the default fonts.
 *
 * Chord columns are measured in the font the chart arrived in: Roboto Mono
 * for Ultimate Guitar, Cousine for Tab4U. A Hebrew line is measured from the
 * right, using the same column mirror as the reader. Each chord keeps the
 * lyric character under its start and the lyric character under its center.
 * Drawing uses those points in the selected font and keeps the center on
 * that character when the chord size changes.
 */

import { characterStops, chordLyricAnchors, lyricAnchorX, measureText, type LayoutFont, type LyricPoint } from "@chords/font-width";
import { separateChords } from "../lyric-layout/layout";
import { chordDisplayOffsets } from "./songPageUtils";

export type { LayoutFont, LyricPoint };

export type SavedChord = {
  chord: string;
  position: number;
  start: LyricPoint;
  center: LyricPoint;
};

export type PlacedChord = SavedChord & { name: string; left: number; width: number };

export type LayoutRow = {
  lyrics: string;
  showText: boolean;
  from: number;
  box: number;
  chords: PlacedChord[];
  /** Extra space opened in the lyric so the chords above it do not overlap. */
  gaps: { index: number; width: number }[];
  contentWidth: number;
};

/** Extends a lyric with spaces so a chart column past the text still has a character. */
export function lyricGrid(text: string, chords: { position: number }[]): string {
  const need = Math.max(text.length, ...chords.map(chord => Number.isFinite(chord.position) ? chord.position + 1 : 0), 0);
  return text.length >= need ? text : text + " ".repeat(need - text.length);
}

/** Records start and center from the default font. Later fonts only project these points. */
export function saveChordAnchors(
  font: LayoutFont,
  lyrics: string,
  chords: { chord: string; position: number }[],
  rtl = false,
): SavedChord[] {
  const positioned = rtl ? mirroredChords(lyrics, chords) : chords;
  return chordLyricAnchors(font, lyricGrid(lyrics, positioned), positioned).chords.map(chord => ({
    chord: chord.chord,
    position: chord.column,
    start: chord.start,
    center: chord.center,
  }));
}

/** The reader's RTL column, counted from the right, as a chart column. */
function mirroredChords(lyrics: string, chords: { chord: string; position: number }[]) {
  const names = chords.map(chord => chord.chord);
  const width = Math.max(lyrics.length, ...chords.map((chord, index) => chord.position + names[index].length), 0);
  const offsets = chordDisplayOffsets(chords, names, true, width);
  return chords.map((chord, index) => ({ ...chord, position: offsets[index] }));
}

/**
 * Splits a measured line into rows that fit `width`, then places each chord
 * so its center stays on the saved lyric point. A chord that would cover the
 * previous chord shifts away from it, to the right on a left-to-right line
 * and to the left on a right-to-left line, and the lyric opens at a letter
 * between those centers.
 */
export function layoutChordRows(
  font: LayoutFont,
  lyrics: string,
  chords: SavedChord[],
  names: string[],
  lyricSize: number,
  chordSize: number,
  rtl: boolean,
  width: number,
  showText: boolean,
  gridFont?: LayoutFont,
): LayoutRow[] {
  const spacing = gridFont ?? font;
  const grid = lyricGrid(lyrics, chords);
  const stops = lineStops(spacing, grid, rtl);
  const scale = lyricSize / spacing.unitsPerEm;
  const limit = Math.max(1, width);
  const spans: { from: number; to: number }[] = [];
  let start = 0;
  for (let index = 1; index < stops.length; index += 1) {
    const spanWidth = rtl ? prefixExtent(stops, index) : stops[index].end - stops[start].start;
    if (spanWidth * scale > limit) {
      spans.push({ from: stops[start].index, to: stops[index].index });
      start = index;
    }
  }
  spans.push({ from: stops[start]?.index ?? 0, to: grid.length });
  return spans.map((span, spanIndex) => {
    const last = spanIndex === spans.length - 1;
    const rowLyrics = grid.slice(span.from, span.to);
    const rowStops = lineStops(spacing, rowLyrics, rtl);
    const placed = chords.flatMap((chord, index) => {
      const anchor = chord.start.index;
      const onRow = anchor >= span.from && (anchor < span.to || (last && anchor >= span.to));
      if (!onRow) return [];
      const name = names[index] || chord.chord;
      const local = {
        ...chord,
        start: { index: Math.max(0, chord.start.index - span.from), offset: chord.start.offset },
        center: { index: Math.max(0, chord.center.index - span.from), offset: chord.center.offset },
      };
      const centerX = lyricAnchorX(rowStops, local.center) * scale;
      const chordWidth = (measureText(font, name) * chordSize) / font.unitsPerEm;
      return [{ ...local, name, width: chordWidth, left: centerX - chordWidth / 2, centerX }];
    });
    const lineWidth = (rtl ? prefixExtent(rowStops, Math.max(0, rowStops.length - 1)) : (rowStops.at(-1)?.end ?? 0)) * scale;
    const separated = separateChords(placed.map(chord => ({
      center: chord.centerX,
      width: chord.width,
      index: chord.center.index,
    })));
    const gaps = separated.gaps.map(gap => ({ ...gap }));
    const edge = separated.left.slice();
    if (rtl) {
      const overflow = Math.max(0, ...edge.map(value => -value), 0);
      if (overflow > 0) {
        for (let index = 0; index < edge.length; index += 1) edge[index] += overflow;
        const existing = gaps.find(gap => gap.index === 0);
        if (existing) existing.width += overflow;
        else gaps.push({ index: 0, width: overflow });
      }
    }
    gaps.sort((left, right) => left.index - right.index);
    const gapWidth = gaps.reduce((sum, gap) => sum + gap.width, 0);
    const reach = Math.max(lineWidth + gapWidth, ...edge.map((value, index) => value + placed[index].width), 0);
    const box = rtl ? Math.max(limit, reach) : limit;
    return {
      lyrics: showText ? rowLyrics : "",
      showText,
      from: span.from,
      box,
      gaps,
      contentWidth: reach,
      chords: placed.map(({ centerX: _centerX, ...chord }, index) => ({
        ...chord,
        left: rtl ? box - edge[index] - chord.width : separated.left[index],
      })),
    };
  });
}

type LineStop = { index: number; character: string; start: number; end: number };

/**
 * Stops for a right-to-left line. `start` and `end` are distances from the
 * right edge, increasing toward the left. A Hebrew run reads from that
 * edge. A Latin run keeps its own left-to-right order.
 */
function lineStops(font: LayoutFont, text: string, rtl: boolean): LineStop[] {
  if (!rtl) return characterStops(font, text);
  const items: { index: number; character: string; kind: "R" | "L" | "N" | "M" }[] = [];
  let utf16 = 0;
  for (const character of text) {
    items.push({ index: utf16, character, kind: charKind(character) });
    utf16 += character.length;
  }
  const resolved: ("R" | "L")[] = [];
  let previous: "R" | "L" = "R";
  for (let index = 0; index < items.length; index += 1) {
    const kind = items[index].kind;
    if (kind === "M") resolved.push(previous);
    else if (kind === "N") {
      let next: "R" | "L" = "R";
      for (let ahead = index + 1; ahead < items.length; ahead += 1) {
        const following = items[ahead].kind;
        if (following === "R" || following === "L") { next = following; break; }
      }
      resolved.push(previous === next ? previous : "R");
    } else {
      resolved.push(kind);
      previous = kind;
    }
  }
  const runs: { kind: "R" | "L"; from: number; to: number }[] = [];
  resolved.forEach((kind, index) => {
    const last = runs[runs.length - 1];
    if (last && last.kind === kind) last.to = index + 1;
    else runs.push({ kind, from: index, to: index + 1 });
  });
  const placed: LineStop[] = [];
  let cursor = 0;
  for (const run of runs) {
    const slice = items.slice(run.from, run.to).map(item => item.character).join("");
    const stops = characterStops(font, slice);
    const runWidth = stops.at(-1)?.end ?? 0;
    const base = items[run.from]?.index ?? 0;
    for (const stop of stops) {
      placed.push(run.kind === "R"
        ? { ...stop, index: base + stop.index, start: cursor + stop.start, end: cursor + stop.end }
        : {
            ...stop,
            index: base + stop.index,
            start: cursor + (runWidth - stop.start),
            end: cursor + (runWidth - stop.end),
          });
    }
    cursor += runWidth;
  }
  return placed.sort((left, right) => left.index - right.index);
}

function prefixExtent(stops: LineStop[], index: number): number {
  let max = 0;
  for (let cursor = 0; cursor <= index && cursor < stops.length; cursor += 1) {
    max = Math.max(max, stops[cursor].start, stops[cursor].end);
  }
  return max;
}

function charKind(character: string): "R" | "L" | "N" | "M" {
  if (/^\p{M}$/u.test(character)) return "M";
  const code = character.codePointAt(0) ?? 0;
  if ((code >= 0x0590 && code <= 0x05ff) || (code >= 0xfb1d && code <= 0xfb4f)) return "R";
  if (/^\p{L}$/u.test(character) || /^\p{N}$/u.test(character)) return "L";
  return "N";
}
