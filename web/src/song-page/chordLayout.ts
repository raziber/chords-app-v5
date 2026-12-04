/**
 * Chord placement projected from the default fonts.
 *
 * English songs are measured once in Roboto Mono, the default Latin font.
 * Each chord keeps the chart column, plus the lyric character under its
 * start and the lyric character under its center. Drawing uses those saved
 * points in Inter or Roboto Mono, and keeps the center on that character
 * when the chord size changes. Hebrew sheets keep the column layout.
 */

import { characterStops, chordLyricAnchors, lyricAnchorX, measureText, type LayoutFont, type LyricPoint } from "@chords/font-width";

/** Measured placement is for English sheets. Hebrew text keeps the column layout. */
export function measuredChordsSupported(rtl: boolean, lines: { text?: string }[]): boolean {
  if (rtl) return false;
  return !lines.some(line => /[\u0590-\u05ff]/.test(line.text ?? ""));
}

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
  chords: PlacedChord[];
};

/** Extends a lyric with spaces so a chart column past the text still has a character. */
export function lyricGrid(text: string, chords: { position: number }[]): string {
  const need = Math.max(text.length, ...chords.map(chord => Number.isFinite(chord.position) ? chord.position + 1 : 0), 0);
  return text.length >= need ? text : text + " ".repeat(need - text.length);
}

/** Records start and center from the default font. Later fonts only project these points. */
export function saveChordAnchors(font: LayoutFont, lyrics: string, chords: { chord: string; position: number }[]): SavedChord[] {
  return chordLyricAnchors(font, lyricGrid(lyrics, chords), chords).chords.map(chord => ({
    chord: chord.chord,
    position: chord.column,
    start: chord.start,
    center: chord.center,
  }));
}

/**
 * Splits a measured line into rows that fit `width`, then places each chord
 * so its center stays on the saved lyric point.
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
): LayoutRow[] {
  const grid = lyricGrid(lyrics, chords);
  const stops = characterStops(font, grid);
  const scale = lyricSize / font.unitsPerEm;
  const limit = Math.max(1, width);
  const spans: { from: number; to: number }[] = [];
  let start = 0;
  for (let index = 1; index < stops.length; index += 1) {
    if ((stops[index].end - stops[start].start) * scale > limit) {
      spans.push({ from: stops[start].index, to: stops[index].index });
      start = index;
    }
  }
  spans.push({ from: stops[start]?.index ?? 0, to: grid.length });
  return spans.map((span, spanIndex) => {
    const last = spanIndex === spans.length - 1;
    const rowLyrics = grid.slice(span.from, span.to);
    const rowStops = characterStops(font, rowLyrics);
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
      const center = lyricAnchorX(rowStops, local.center) * scale;
      const chordWidth = (measureText(font, name) * chordSize) / font.unitsPerEm;
      // The saved center is a distance from the start of the text. In a
      // right-to-left row that start is the right edge.
      const visual = rtl ? width - center : center;
      return [{ ...local, name, width: chordWidth, left: visual - chordWidth / 2 }];
    });
    return { lyrics: showText ? rowLyrics : "", showText, from: span.from, chords: placed };
  });
}
