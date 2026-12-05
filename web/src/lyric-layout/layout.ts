/**
 * Lay out one lyric line as the blue and red rectangles the positioning demo draws.
 *
 * A chord is saved as the lyric letter its center belongs to, and how far
 * through that letter the center sits (0 at the glyph start, 1 at its end).
 * The font in use turns that point into a pixel offset. A chord with no letter
 * is drawn before the lyric.
 *
 * A word stays one blue box while the chords above it fit. When two chord
 * boxes would overlap, the word splits on a letter boundary between those
 * centers and the later piece can shift right. Pieces of the same word start
 * with no gap, so a fit still reads as one word. The gap between words is the
 * measured width of the space.
 */

export type LyricPoint = { index: number; offset: number };

export type LineChord = {
  id: number;
  name: string;
  anchor: LyricPoint | null;
};

export type Stop = { index: number; start: number; end: number };

export type LineMeasure = {
  unitsPerEm: number;
  width: (text: string) => number;
  stops: (text: string) => Stop[];
};

export type LayoutGroup = {
  id: number;
  chordId: number | null;
  /** Pieces of one word share this id so a fit can be drawn as one blue box. */
  wordId: number | null;
  text: string;
  showBlue: boolean;
  blueWidth: number;
  red: { name: string; width: number; centerOffset: number } | null;
  /** Space inserted before this group when it is not at the start of a row. */
  gapBefore: number;
};

export type PlacedGroup = {
  id: number;
  wordId: number | null;
  x: number;
  y: number;
  redX: number;
  text: string;
  showBlue: boolean;
  blueWidth: number;
  red: { name: string; width: number } | null;
};

export type BoxMetrics = {
  blueHeight: number;
  redHeight: number;
  verticalSpacing: number;
  rowMargin: number;
  chordGap: number;
};

/** Minimum clear space between two chord boxes, in unzoomed pixels. */
export const CHORD_GAP = 4;

export type ChordSlot = { center: number; width: number; index: number };

/**
 * Move later chords right until they clear the chord before them.
 * A gap opens on a letter boundary between the two centers, so each center
 * stays on its letter. The first chord is left where it is, even when it
 * starts before the line.
 */
export function separateChords(slots: ChordSlot[], gap = CHORD_GAP): { left: number[]; gaps: { index: number; width: number }[] } {
  const order = slots.map((slot, orderIndex) => ({ ...slot, orderIndex })).sort((a, b) => a.center - b.center || a.index - b.index);
  const left = new Array<number>(slots.length);
  const gaps: { index: number; width: number }[] = [];
  let inserted = 0;
  let lastRight = -Infinity;
  let previousIndex = -1;
  for (const slot of order) {
    let slotLeft = slot.center - slot.width / 2 + inserted;
    if (lastRight !== -Infinity && slotLeft < lastRight + gap) {
      const extra = lastRight + gap - slotLeft;
      const split = Math.max(previousIndex + 1, Math.min(slot.index, Math.ceil((previousIndex + slot.index) / 2)));
      const existing = gaps.find((item) => item.index === split);
      if (existing) existing.width += extra;
      else gaps.push({ index: split, width: extra });
      inserted += extra;
      slotLeft += extra;
    }
    left[slot.orderIndex] = slotLeft;
    lastRight = slotLeft + slot.width;
    previousIndex = slot.index;
  }
  return { left, gaps };
}

const SAMPLE_LYRICS = 'Yesterday I heard a disproportionatelylongword ringing out';

/**
 * One long sample line: chords before the words, one chord on a short word,
 * two chords on a long word, and one chord later in the line.
 */
export function sampleLine(): { lyrics: string; chords: LineChord[] } {
  const longWord = 'disproportionatelylongword';
  const longAt = SAMPLE_LYRICS.indexOf(longWord);
  const ringing = SAMPLE_LYRICS.indexOf('ringing');
  return {
    lyrics: SAMPLE_LYRICS,
    chords: [
      { id: 1, name: 'G', anchor: null },
      { id: 2, name: 'D', anchor: null },
      { id: 3, name: 'C', anchor: { index: 0, offset: 0.5 } },
      { id: 4, name: 'Am7', anchor: { index: longAt + 2, offset: 0.5 } },
      { id: 5, name: 'Fmaj7', anchor: { index: longAt + 5, offset: 0.5 } },
      { id: 6, name: 'G7', anchor: { index: ringing, offset: 0.5 } },
    ],
  };
}

/**
 * Design-unit position of a saved lyric point.
 * Same rule as `lyricAnchorX` in the font measurement library.
 */
export function lyricAnchorX(stops: Stop[], anchor: LyricPoint): number {
  if (!stops.length) return 0;
  if (!Number.isFinite(anchor.index)) return 0;
  const last = stops[stops.length - 1];
  if (anchor.index > last.index) return last.end;
  let stop = stops[0];
  for (const candidate of stops) {
    if (candidate.index <= anchor.index) stop = candidate;
    else break;
  }
  const offset = Number.isFinite(anchor.offset) ? Math.min(1, Math.max(0, anchor.offset)) : 0;
  return stop.start + (stop.end - stop.start) * offset;
}

/**
 * Build rectangle groups for one line.
 * Widths are unzoomed pixels. `lyricSize` and `chordSize` are CSS pixel sizes.
 */
export function buildGroups(
  lyrics: string,
  chords: LineChord[],
  measure: LineMeasure,
  lyricSize: number,
  chordSize: number,
): LayoutGroup[] {
  if (!(measure.unitsPerEm > 0) || !(lyricSize > 0) || !(chordSize > 0)) {
    throw new Error('Font units and lyric and chord sizes must be positive');
  }
  const lyricScale = lyricSize / measure.unitsPerEm;
  const chordScale = chordSize / measure.unitsPerEm;
  const stops = measure.stops(lyrics);
  const stopByIndex = new Map(stops.map((stop) => [stop.index, stop]));
  const chordWidth = (name: string) => measure.width(name) * chordScale;
  const span = (start: number, end: number) => {
    if (end <= start) return 0;
    const left = stopByIndex.get(start);
    const right = stopByIndex.get(end - 1);
    if (!left || !right) return measure.width(lyrics.slice(start, end)) * lyricScale;
    return (right.end - left.start) * lyricScale;
  };

  const intro: LineChord[] = [];
  const trailing: LineChord[] = [];
  const at = new Map<number, LineChord[]>();
  for (const chord of chords) {
    if (!chord.anchor || chord.anchor.index < 0) intro.push(chord);
    else if (chord.anchor.index >= lyrics.length) trailing.push(chord);
    else {
      const list = at.get(chord.anchor.index) ?? [];
      list.push(chord);
      at.set(chord.anchor.index, list);
    }
  }

  const groups: LayoutGroup[] = [];
  let pendingGap = 0;
  let started = false;
  let plainId = -1;
  let nextWordId = 1;

  const push = (group: Omit<LayoutGroup, 'gapBefore'>, gap: number) => {
    groups.push({ ...group, gapBefore: started ? gap : 0 });
    started = true;
  };

  const redOnly = (chord: LineChord): Omit<LayoutGroup, 'gapBefore'> => {
    const width = chordWidth(chord.name);
    return {
      id: chord.id,
      chordId: chord.id,
      wordId: null,
      text: '',
      showBlue: false,
      blueWidth: width,
      red: { name: chord.name, width, centerOffset: width / 2 },
    };
  };

  for (const chord of intro) push(redOnly(chord), CHORD_GAP);

  for (const token of tokens(lyrics)) {
    const chordsHere = chordsIn(at, token.start, token.text.length);
    if (isSpace(token.text)) {
      if (chordsHere.length === 0) {
        pendingGap += span(token.start, token.start + token.text.length);
        continue;
      }
      for (const chord of chordsHere) {
        push(redOnly(chord), pendingGap > 0 ? pendingGap : CHORD_GAP);
        pendingGap = CHORD_GAP;
      }
      continue;
    }

    const pieces = splitWord(token.text, token.start, chordsHere);
    const wordId = nextWordId;
    nextWordId += 1;
    const opening = pendingGap > 0 ? pendingGap : started ? CHORD_GAP : 0;
    pendingGap = 0;
    pieces.forEach((piece, index) => {
      if (!piece.chord) {
        push({
          id: plainId,
          chordId: null,
          wordId,
          text: piece.text,
          showBlue: piece.text.length > 0,
          blueWidth: span(piece.start, piece.start + piece.text.length),
          red: null,
        }, index === 0 ? opening : 0);
        plainId -= 1;
        return;
      }
      const width = chordWidth(piece.chord.name);
      if (piece.text.length === 0) {
        const boundary = lyricAnchorX(stops, { index: piece.start, offset: 0 }) * lyricScale;
        const center = lyricAnchorX(stops, piece.chord.anchor ?? { index: piece.start, offset: 0 }) * lyricScale;
        push({
          id: piece.chord.id,
          chordId: piece.chord.id,
          wordId,
          text: '',
          showBlue: false,
          blueWidth: 0,
          red: { name: piece.chord.name, width, centerOffset: center - boundary },
        }, index === 0 ? opening : 0);
        return;
      }
      const left = lyricAnchorX(stops, { index: piece.start, offset: 0 }) * lyricScale;
      const center = lyricAnchorX(stops, piece.chord.anchor!) * lyricScale;
      push({
        id: piece.chord.id,
        chordId: piece.chord.id,
        wordId,
        text: piece.text,
        showBlue: true,
        blueWidth: span(piece.start, piece.start + piece.text.length),
        red: { name: piece.chord.name, width, centerOffset: center - left },
      }, index === 0 ? opening : 0);
    });
  }

  for (const chord of trailing) {
    push(redOnly(chord), pendingGap > 0 ? pendingGap : CHORD_GAP);
    pendingGap = CHORD_GAP;
  }

  return groups;
}

/**
 * Place groups across the container. A group that would pass the right edge
 * moves to the next row, unless it is already at the left edge.
 * Chord centers stay locked to their letters: when a chord would overlap the
 * previous chord, the whole group shifts right by the same amount.
 */
export function placeGroups(
  groups: LayoutGroup[],
  containerWidth: number,
  zoom: number,
  box: BoxMetrics,
): { placed: PlacedGroup[]; height: number } {
  const scale = (value: number) => value * zoom;
  const blueH = scale(box.blueHeight);
  const redH = scale(box.redHeight);
  const rowH = redH + scale(box.verticalSpacing) + blueH;
  const rowGap = scale(box.rowMargin);
  const chordGap = scale(box.chordGap);
  let currentX = 0;
  let currentY = 0;
  let lastRedEnd = -Infinity;
  let lineStart = true;
  const placed: PlacedGroup[] = [];

  const settle = (group: LayoutGroup, blueX: number) => {
    const blueW = scale(group.blueWidth);
    const redW = group.red ? scale(group.red.width) : 0;
    const redOff = group.red ? scale(group.red.centerOffset) : 0;
    if (!group.red) return { finalBlueX: blueX, finalRedX: 0, end: blueX + blueW, blueW, redW };
    const ideal = blueX + redOff - redW / 2;
    const shift = Math.max(0, Math.max(0, lastRedEnd + chordGap) - ideal);
    const finalBlueX = blueX + shift;
    const finalRedX = ideal + shift;
    return {
      finalBlueX,
      finalRedX,
      end: Math.max(finalBlueX + blueW, finalRedX + redW),
      blueW,
      redW,
    };
  };

  for (const group of groups) {
    let blueX = lineStart ? currentX : currentX + scale(group.gapBefore);
    let settled = settle(group, blueX);
    if (settled.end > containerWidth && settled.finalBlueX > 0) {
      currentY += rowH + rowGap;
      currentX = 0;
      lastRedEnd = -Infinity;
      lineStart = true;
      blueX = 0;
      settled = settle(group, 0);
    }
    placed.push({
      id: group.id,
      wordId: group.wordId,
      x: settled.finalBlueX,
      y: currentY,
      redX: settled.finalRedX,
      text: group.text,
      showBlue: group.showBlue,
      blueWidth: settled.blueW,
      red: group.red ? { name: group.red.name, width: settled.redW } : null,
    });
    if (group.red) lastRedEnd = settled.finalRedX + settled.redW;
    currentX = settled.finalBlueX + settled.blueW;
    lineStart = false;
  }

  return { placed, height: groups.length ? currentY + rowH : 0 };
}

function tokens(lyrics: string): { text: string; start: number }[] {
  return [...lyrics.matchAll(/\s+|\S+/g)].map((match) => ({ text: match[0], start: match.index ?? 0 }));
}

function isSpace(text: string): boolean {
  return /^\s+$/.test(text);
}

function chordsIn(at: Map<number, LineChord[]>, start: number, length: number): LineChord[] {
  const found: LineChord[] = [];
  for (let index = start; index < start + length; index += 1) found.push(...(at.get(index) ?? []));
  return found;
}

function splitWord(word: string, wordStart: number, chords: LineChord[]): { text: string; start: number; chord: LineChord | null }[] {
  if (chords.length === 0) return [{ text: word, start: wordStart, chord: null }];
  const bounds = [0];
  for (let i = 0; i < chords.length - 1; i += 1) {
    const left = (chords[i].anchor?.index ?? wordStart) - wordStart;
    const right = (chords[i + 1].anchor?.index ?? wordStart) - wordStart;
    let split = Math.max(left + 1, Math.min(right, Math.ceil((left + right) / 2)));
    if (split <= bounds[bounds.length - 1]) split = bounds[bounds.length - 1] + 1;
    if (split > word.length) split = word.length;
    bounds.push(split);
  }
  bounds.push(word.length);
  return chords.map((chord, index) => ({
    text: word.slice(bounds[index], bounds[index + 1]),
    start: wordStart + bounds[index],
    chord,
  }));
}
