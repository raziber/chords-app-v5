// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { characterStops, measureText, parseFont } from '@chords/font-width';
import { buildGroups, placeGroups, sampleLine, type LineChord, type LineMeasure } from './layout';

const box = { blueHeight: 20, redHeight: 12, verticalSpacing: 2, rowMargin: 4, chordGap: 4 };

function fakeMeasure(charWidth = 10, spaceWidth = 4): LineMeasure {
  return {
    unitsPerEm: 10,
    width(text) {
      return [...text].reduce((sum, character) => sum + (character === ' ' ? spaceWidth : charWidth), 0);
    },
    stops(text) {
      let x = 0;
      return [...text].map((character, index) => {
        const advance = character === ' ' ? spaceWidth : charWidth;
        const stop = { index, start: x, end: x + advance };
        x += advance;
        return stop;
      });
    },
  };
}

function fromFont(file: string): LineMeasure {
  const font = parseFont(readFileSync(new URL(`../../../${file}`, import.meta.url)));
  return {
    unitsPerEm: font.unitsPerEm,
    width: (text) => measureText(font, text),
    stops: (text) => characterStops(font, text),
  };
}

describe('lyric rectangle groups', () => {
  it('keeps a chord center on its letter', () => {
    const groups = buildGroups('Hello', [{ id: 1, name: 'C', anchor: { index: 0, offset: 0.5 } }], fakeMeasure(), 10, 10);
    expect(groups).toHaveLength(1);
    expect(groups[0]).toMatchObject({ text: 'Hello', showBlue: true, blueWidth: 50, chordId: 1 });
    expect(groups[0].red).toEqual({ name: 'C', width: 10, centerOffset: 5 });
  });

  it('draws chords that have no letter before the lyric', () => {
    const chords: LineChord[] = [
      { id: 1, name: 'G', anchor: null },
      { id: 2, name: 'C', anchor: { index: 0, offset: 0.5 } },
    ];
    const placed = placeGroups(buildGroups('Hi', chords, fakeMeasure(), 10, 10), 400, 1, box);
    expect(placed.placed[0]).toMatchObject({ showBlue: false, text: '', x: 0, redX: 0 });
    expect(placed.placed[0].red?.name).toBe('G');
    expect(placed.placed[1].text).toBe('Hi');
    expect(placed.placed[1].x).toBeGreaterThan(placed.placed[0].red!.width);
  });

  it('keeps one word flush when two chords fit', () => {
    const chords: LineChord[] = [
      { id: 1, name: 'A', anchor: { index: 0, offset: 0.5 } },
      { id: 2, name: 'B', anchor: { index: 3, offset: 0.5 } },
    ];
    const groups = buildGroups('abcd', chords, fakeMeasure(), 10, 10);
    expect(groups.map((group) => group.text).join('')).toBe('abcd');
    expect(groups[1].gapBefore).toBe(0);
    const placed = placeGroups(groups, 400, 1, box);
    expect(placed.placed[1].x).toBe(placed.placed[0].x + placed.placed[0].blueWidth);
  });

  it('splits a word when two chords would overlap', () => {
    const chords: LineChord[] = [
      { id: 1, name: 'WWW', anchor: { index: 0, offset: 0.5 } },
      { id: 2, name: 'WWW', anchor: { index: 3, offset: 0.5 } },
    ];
    const groups = buildGroups('abcd', chords, fakeMeasure(), 10, 10);
    expect(groups.map((group) => group.text)).toEqual(['ab', 'cd']);
    expect(groups[1].gapBefore).toBe(0);
    const placed = placeGroups(groups, 400, 1, box);
    expect(placed.placed[1].x).toBeGreaterThan(placed.placed[0].x + placed.placed[0].blueWidth);
    const firstCenter = placed.placed[0].redX + placed.placed[0].red!.width / 2;
    const secondCenter = placed.placed[1].redX + placed.placed[1].red!.width / 2;
    expect(firstCenter).toBe(placed.placed[0].x + groups[0].red!.centerOffset);
    expect(secondCenter).toBe(placed.placed[1].x + groups[1].red!.centerOffset);
    expect(placed.placed[1].redX).toBeGreaterThanOrEqual(placed.placed[0].redX + placed.placed[0].red!.width + box.chordGap);
  });

  it('uses the measured space between words and wraps a line that does not fit', () => {
    const groups = buildGroups('abcd efgh', [], fakeMeasure(), 10, 10);
    expect(groups[1].gapBefore).toBe(4);
    const placed = placeGroups(groups, 50, 1, box);
    expect(placed.placed[0]).toMatchObject({ text: 'abcd', x: 0, y: 0 });
    expect(placed.placed[1]).toMatchObject({ text: 'efgh', x: 0 });
    expect(placed.placed[1].y).toBeGreaterThan(0);
  });

  it('keeps the saved letter when the font changes', () => {
    const lyrics = 'Hello';
    const chords: LineChord[] = [{ id: 1, name: 'Cmaj7', anchor: { index: 1, offset: 0.5 } }];
    const fonts = [
      fromFont('font-width/fixtures/Inter-Regular-latin.ttf'),
      fromFont('font-width/fixtures/RobotoMono-Regular.ttf'),
    ];
    const placed = fonts.map((measure) => buildGroups(lyrics, chords, measure, 20, 16));
    expect(placed[0][0].text).toBe('Hello');
    expect(placed[1][0].text).toBe('Hello');
    expect(placed[0][0].red!.centerOffset).not.toBe(placed[1][0].red!.centerOffset);
    placed.forEach((groups, index) => {
      const stops = fonts[index].stops(lyrics);
      const letter = stops.find((stop) => stop.index === 1)!;
      const scale = 20 / fonts[index].unitsPerEm;
      const center = ((letter.start + letter.end) / 2) * scale;
      expect(groups[0].red!.centerOffset).toBeCloseTo(center, 5);
    });
  });

  it('builds the sample with a chord before the lyric and two chords on the long word', () => {
    const { lyrics, chords } = sampleLine();
    const groups = buildGroups(lyrics, chords, fakeMeasure(), 18, 16);
    expect(groups[0]).toMatchObject({ showBlue: false, red: { name: 'G' } });
    expect(groups[1]).toMatchObject({ showBlue: false, red: { name: 'D' } });
    const start = groups.findIndex((group) => group.text.startsWith('disp'));
    expect(groups[start].text + groups[start + 1].text).toBe('disproportionatelylongword');
    expect(groups[start + 1].gapBefore).toBe(0);
  });
});
