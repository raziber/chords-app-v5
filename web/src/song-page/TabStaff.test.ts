import { describe, expect, it } from 'vitest';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  extractTabMeasures,
  layoutTabStaff,
  resolveTabStaffLabels,
  TabStaff,
  tabStaffMetrics,
  transposeTabMark,
} from './TabStaff';
import { prepareReaderLines } from './tabParse';
import type { Line } from '../types';

function renderedMarks(markup: string) {
  return [...markup.matchAll(
    /<rect class="tab-mark-bg" x="([\d.-]+)" y="[\d.-]+" width="([\d.]+)"[^>]*>(?:<\/rect>)?<text class="tab-mark" x="([\d.-]+)"[^>]*>([^<]+)<\/text>/g,
  )].map((match) => ({
    rectX: Number(match[1]),
    width: Number(match[2]),
    textX: Number(match[3]),
    text: match[4],
  }));
}

describe('TabStaff', () => {
  it('renders parsed frets as SVG instead of ASCII dashes', () => {
    const [line] = prepareReaderLines([{
      type: 'tab',
      lines: [
        'eb|---------------15----14------|',
        'Bb|-----15---------------------|',
        'Gb|---------14-12-----14----14-|',
        'Db|---12-----------------------|',
        'Ab|----------------------------|',
        'Eb|----------------------------|',
      ],
    }]);
    const markup = renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: 0,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    }));
    expect(markup).toContain('<svg');
    expect(markup).toContain('>15<');
    expect(markup).toContain('>eb<');
    expect(markup).toContain('tab-label-rail');
    const railWidth = Number(markup.match(/tab-label-rail" style="width:(\d+)px/)?.[1]);
    expect(railWidth).toBeGreaterThanOrEqual(36);
    expect(markup).not.toContain('---------------15');
    const bars = [...markup.matchAll(/class="tab-bar" x1="([\d.]+)" y1="([\d.]+)" x2="([\d.]+)" y2="([\d.]+)"/g)];
    expect(bars.length).toBeGreaterThan(0);
    const [, , y1, , y2] = bars[0];
    expect(Number(y1)).toBeGreaterThan(8);
    expect(Number(y2) - Number(y1)).toBe(5 * 18);
  });

  it('centers a multi-digit fret on the columns it occupies', () => {
    const [line] = prepareReaderLines([{
      type: 'tab',
      lines: [
        'e|10-\\-8---|',
        'B|--------|',
        'G|--------|',
        'D|--------|',
        'A|--------|',
        'E|--------|',
      ],
    }]);
    const markup = renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: 0,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    }));
    const ten = markup.match(/<text class="tab-mark" x="([\d.]+)"[^>]*>10</);
    const slide = markup.match(/<text class="tab-mark" x="([\d.]+)"[^>]*>\\</);
    const eight = markup.match(/<text class="tab-mark" x="([\d.]+)"[^>]*>8</);
    const tenX = Number(ten?.[1]);
    const slideX = Number(slide?.[1]);
    const eightX = Number(eight?.[1]);
    expect(slideX - tenX).toBeCloseTo((eightX - slideX) * 1.25, 5);
    const closing = [...markup.matchAll(/class="tab-bar" x1="([\d.]+)" y1="([\d.]+)" x2="[\d.]+" y2="([\d.]+)"/g)].at(-1);
    expect(Number(closing?.[3]) - Number(closing?.[2])).toBe(5 * 18);
    expect(Number(closing?.[1])).toBeGreaterThan(eightX);
  });

  it('keeps chord buttons and a repeat marker on the staff', () => {
    const [line] = prepareReaderLines([
      { type: 'chords', chords: [{ chord: 'C', position: 4 }] },
      { type: 'lyrics', text: 'e|---0-------|' },
      { type: 'lyrics', text: 'B|---1-------|' },
      { type: 'lyrics', text: 'G|---0-------|' },
      { type: 'lyrics', text: 'D|---2-------|' },
      { type: 'lyrics', text: 'A|---3-------|' },
      { type: 'lyrics', text: 'E|-----------| x2' },
    ]);
    const markup = renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: 2,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    }));
    expect(markup).toContain('>D<');
    expect(markup).toContain('x2');
  });

  it('displays canonical chord spellings above a tablature staff', () => {
    const [line] = prepareReaderLines([
      { type: 'chords', chords: [{ chord: 'F#m7-5', position: 4 }] },
      { type: 'lyrics', text: 'e|---0-------|' },
      { type: 'lyrics', text: 'B|---1-------|' },
      { type: 'lyrics', text: 'G|---0-------|' },
      { type: 'lyrics', text: 'D|---2-------|' },
      { type: 'lyrics', text: 'A|---3-------|' },
      { type: 'lyrics', text: 'E|-----------|' },
    ]);
    const zeroMarkup = renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: 0,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    }));
    expect(zeroMarkup).toContain('>F#m7b5</button>');
    expect(zeroMarkup).not.toContain('>F#m7-5<');

    const transposedMarkup = renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: 1,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    }));
    expect(transposedMarkup).toContain('>Gm7b5</button>');
  });

  it('shifts frets and chords when transposing up while keeping tuning labels unchanged', () => {
    const [line] = prepareReaderLines([
      { type: 'chords', chords: [{ chord: 'C', position: 4 }] },
      { type: 'lyrics', text: 'e|---0---9---|' },
      { type: 'lyrics', text: 'B|---1-------|' },
      { type: 'lyrics', text: 'G|---0-------|' },
      { type: 'lyrics', text: 'D|---2-------|' },
      { type: 'lyrics', text: 'A|---3-------|' },
      { type: 'lyrics', text: 'E|-----------|' },
    ]);
    const markup = renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: 2,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    }));
    expect(markup).toContain('>D</button>');
    expect(renderedMarks(markup).map((mark) => mark.text)).toEqual(['2', '11', '3', '2', '4', '5']);
    expect(markup).toContain('aria-label="Tablature, e B G D A E"');
    const rail = markup.match(/class="tab-label-rail"[^>]*>(.*?)<\/div>/)?.[1] ?? '';
    expect([...rail.matchAll(/>([^<]+)<\/span>/g)].map((match) => match[1])).toEqual(['e', 'B', 'G', 'D', 'A', 'E']);
  });

  it('shifts frets down and sizes and centers marks from displayed text', () => {
    const [line] = prepareReaderLines([{
      type: 'tab',
      lines: [
        'e|--9---10---|',
        'B|-----------|',
        'G|-----------|',
        'D|-----------|',
        'A|-----------|',
        'E|-----------|',
      ],
    }]);
    const colWidth = Math.max(9, Math.round(16 * 0.72));
    const up = renderedMarks(renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: 2,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    })));
    expect(up.map((mark) => mark.text)).toEqual(['11', '12']);
    expect(up[0].width).toBe(2 * colWidth);
    expect(up[0].textX).toBeCloseTo(up[0].rectX + up[0].width / 2, 5);
    expect(up[1].width).toBe(2 * colWidth);
    expect(up[1].textX).toBeCloseTo(up[1].rectX + up[1].width / 2, 5);

    const down = renderedMarks(renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: -2,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    })));
    expect(down.map((mark) => mark.text)).toEqual(['7', '8']);
    expect(down[0].width).toBe(colWidth);
    expect(down[0].textX).toBeCloseTo(down[0].rectX + down[0].width / 2, 5);
    expect(down[1].width).toBe(colWidth);
    expect(down[1].textX).toBeCloseTo(down[1].rectX + down[1].width / 2, 5);
  });

  it('shifts parenthesized fret marks while leaving letters and techniques unchanged', () => {
    const [line] = prepareReaderLines([{
      type: 'tab',
      lines: [
        'e|-5h7p5b-(12)-/10\\8~^*x-full-|',
        'B|----------------------------|',
        'G|----------------------------|',
        'D|----------------------------|',
        'A|----------------------------|',
        'E|----------------------------|',
      ],
    }]);
    const colWidth = Math.max(9, Math.round(16 * 0.72));
    const up = renderedMarks(renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: 2,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    })));
    expect(up.map((mark) => mark.text)).toEqual([
      '7', 'h', '9', 'p', '7', 'b', '(14)', '/', '12', '\\', '10', '~', '^', '*', 'x', 'full',
    ]);
    expect(up[6].width).toBe(4 * colWidth);

    const down = renderedMarks(renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: -3,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    })));
    expect(down.map((mark) => mark.text)).toEqual([
      '2', 'h', '4', 'p', '2', 'b', '(9)', '/', '7', '\\', '5', '~', '^', '*', 'x', 'full',
    ]);
    expect(down[6].width).toBe(3 * colWidth);
  });

  it('renders signed negative fret numbers when transposing below open strings', () => {
    const [line] = prepareReaderLines([{
      type: 'tab',
      lines: [
        'e|--0--1--(0)--|',
        'B|-------------|',
        'G|-------------|',
        'D|-------------|',
        'A|-------------|',
        'E|-------------|',
      ],
    }]);
    const colWidth = Math.max(9, Math.round(16 * 0.72));
    const marks = renderedMarks(renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: -2,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    })));
    expect(marks.map((mark) => mark.text)).toEqual(['-2', '-1', '(-2)']);
    expect(marks[0].width).toBe(2 * colWidth);
    expect(marks[0].textX).toBeCloseTo(marks[0].rectX + marks[0].width / 2, 5);
    expect(marks[2].width).toBe(4 * colWidth);
    expect(marks[2].textX).toBeCloseTo(marks[2].rectX + marks[2].width / 2, 5);
  });

  it('leaves frets, parenthesized marks, techniques, and chords unchanged when steps is 0', () => {
    const [line] = prepareReaderLines([
      { type: 'chords', chords: [{ chord: 'Am', position: 4 }] },
      { type: 'lyrics', text: 'e|--0--9h10--(12)--|' },
      { type: 'lyrics', text: 'B|-----------------|' },
      { type: 'lyrics', text: 'G|-----------------|' },
      { type: 'lyrics', text: 'D|-----------------|' },
      { type: 'lyrics', text: 'A|-----------------|' },
      { type: 'lyrics', text: 'E|-----------------|' },
    ]);
    const markup = renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: 0,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    }));
    expect(markup).toContain('>Am</button>');
    expect(renderedMarks(markup).map((mark) => mark.text)).toEqual(['0', '9', 'h', '10', '(12)']);
    expect(transposeTabMark('0', 0)).toBe('0');
    expect(transposeTabMark('(12)', 0)).toBe('(12)');
    expect(transposeTabMark('h', 0)).toBe('h');
  });

  it('prevents widened frets from overlapping immediately adjacent marks', () => {
    const [line] = prepareReaderLines([{
      type: 'tab',
      lines: [
        'e|-9h10---5-|',
        'B|----------|',
        'G|----------|',
        'D|----------|',
        'A|----------|',
        'E|----------|',
      ],
    }]);
    const marks = renderedMarks(renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: 2,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
    })));
    expect(marks.map((mark) => mark.text)).toEqual(['11', 'h', '12', '7']);
    expect(marks[0].rectX + marks[0].width).toBeLessThanOrEqual(marks[1].rectX);
    expect(marks[1].rectX + marks[1].width).toBeLessThanOrEqual(marks[2].rectX);
    expect(marks[2].rectX + marks[2].width).toBeLessThanOrEqual(marks[3].rectX);
  });

  it('derives string labels from song tuning while keeping untuned and mismatched staves unchanged', () => {
    const [standardLine] = prepareReaderLines([{
      type: 'tab',
      lines: [
        'e|---0---2---|',
        'B|---1---3---|',
        'G|---0---2---|',
        'D|---2---0---|',
        'A|---3-------|',
        'E|-----------|',
      ],
    }]);

    const dropDMarkup = renderToStaticMarkup(createElement(TabStaff, {
      line: standardLine,
      steps: 0,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
      tuning: 'Drop D',
    }));
    const dropDRail = dropDMarkup.match(/class="tab-label-rail"[^>]*>(.*?)<\/div>/)?.[1] ?? '';
    expect([...dropDRail.matchAll(/>([^<]+)<\/span>/g)].map((match) => match[1])).toEqual(['e', 'B', 'G', 'D', 'A', 'D']);
    expect(dropDMarkup).toContain('aria-label="Tablature, e B G D A D"');

    const openDMarkup = renderToStaticMarkup(createElement(TabStaff, {
      line: standardLine,
      steps: 0,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
      tuning: 'Open D',
    }));
    const openDRail = openDMarkup.match(/class="tab-label-rail"[^>]*>(.*?)<\/div>/)?.[1] ?? '';
    expect([...openDRail.matchAll(/>([^<]+)<\/span>/g)].map((match) => match[1])).toEqual(['d', 'A', 'F#', 'D', 'A', 'D']);
    expect(openDMarkup).toContain('aria-label="Tablature, d A F# D A D"');

    const customMarkup = renderToStaticMarkup(createElement(TabStaff, {
      line: standardLine,
      steps: 0,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
      tuning: 'C G C G C e',
    }));
    const customRail = customMarkup.match(/class="tab-label-rail"[^>]*>(.*?)<\/div>/)?.[1] ?? '';
    expect([...customRail.matchAll(/>([^<]+)<\/span>/g)].map((match) => match[1])).toEqual(['e', 'C', 'G', 'C', 'G', 'C']);

    // Existing songs without tuning keep parsed labels as-is.
    const [flatLine] = prepareReaderLines([{
      type: 'tab',
      lines: [
        'eb|---0---|',
        'Bb|---1---|',
        'Gb|---0---|',
        'Db|---2---|',
        'Ab|---3---|',
        'Eb|-------|',
      ],
    }]);
    expect(resolveTabStaffLabels(flatLine.staff!)).toEqual(['eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb']);

    // A 6-string guitar tuning does not overwrite a 4-string bass/ukulele staff.
    const [fourString] = prepareReaderLines([{
      type: 'tab',
      lines: [
        'G|---0---|',
        'D|---2---|',
        'A|---3---|',
        'E|---0---|',
      ],
    }]);
    expect(resolveTabStaffLabels(fourString.staff!, 'Drop D')).toEqual(['G', 'D', 'A', 'E']);

    // Blank labels on a 6-string staff fall back to standard guitar labels.
    expect(resolveTabStaffLabels({
      labels: ['', '', '', '', '', ''],
      columns: 4,
      prefix: 2,
      bars: [],
      strings: Array.from({ length: 6 }, () => ({ label: '', marks: [] })),
    })).toEqual(['e', 'B', 'G', 'D', 'A', 'E']);
  });
});

const fourBarIntroSource: Line[] = [
  {
    type: 'chords',
    chords: [
      { chord: 'Am', position: 2 },
      { chord: 'G', position: 18 },
      { chord: 'C', position: 34 },
      { chord: 'F', position: 50 },
    ],
  },
  { type: 'lyrics', text: 'e|---0---0---0---|---3---3---3---|---0---0---0---|---1---1---1---|' },
  { type: 'lyrics', text: 'B|---1---1---1---|---0---0---0---|---1---1---1---|---1---1---1---|' },
  { type: 'lyrics', text: 'G|---2---2---2---|---0---0---0---|---0---0---0---|---2---2---2---|' },
  { type: 'lyrics', text: 'D|---2---2---2---|---0---0---0---|---2---2---2---|---3---3---3---|' },
  { type: 'lyrics', text: 'A|---0-----------|---2-----------|---3-----------|---3-----------|' },
  { type: 'lyrics', text: 'E|---------------|---3-----------|---------------|---1-----------|' },
  { type: 'lyrics', text: '  1 & 2 & 3 & 4 & 1 & 2 & 3 & 4 & 1 & 2 & 3 & 4 & 1 & 2 & 3 & 4 &' },
  { type: 'lyrics', text: '(x2)' },
];

describe('extractTabMeasures and layoutTabStaff', () => {
  it('splits standard, double-bar, leading-bar, unclosed, and barless staves into measures', () => {
    expect(extractTabMeasures(64, [15, 31, 47, 63])).toEqual([
      { startColumn: 0, endColumn: 16, bars: [15], closingBarCluster: [15] },
      { startColumn: 16, endColumn: 32, bars: [31], closingBarCluster: [31] },
      { startColumn: 32, endColumn: 48, bars: [47], closingBarCluster: [47] },
      { startColumn: 48, endColumn: 64, bars: [63], closingBarCluster: [63] },
    ]);

    expect(extractTabMeasures(18, [0, 8, 9, 17])).toEqual([
      { startColumn: 0, endColumn: 10, bars: [0, 8, 9], closingBarCluster: [8, 9] },
      { startColumn: 10, endColumn: 18, bars: [17], closingBarCluster: [17] },
    ]);

    expect(extractTabMeasures(15, [7])).toEqual([
      { startColumn: 0, endColumn: 8, bars: [7], closingBarCluster: [7] },
      { startColumn: 8, endColumn: 15, bars: [], closingBarCluster: [] },
    ]);

    expect(extractTabMeasures(20, [])).toEqual([
      { startColumn: 0, endColumn: 20, bars: [], closingBarCluster: [] },
    ]);
  });

  it('computes bars-per-row from available container widths and only scales down when a single bar overflows', () => {
    const [line] = prepareReaderLines(fourBarIntroSource);
    const staff = line.staff!;
    const metrics = tabStaffMetrics(staff, 16);
    expect(metrics.colWidth).toBe(12);
    expect(metrics.labelWidth).toBe(41);

    const unmeasured = layoutTabStaff({
      staff,
      chords: line.chords,
      lyrics: line.lyrics,
      steps: 0,
      lyricSize: 16,
    });
    expect(unmeasured.rows.map((row) => row.measureCount)).toEqual([4]);
    expect(unmeasured.rows[0].scale).toBe(1);
    expect(unmeasured.rows[0].naturalWidth).toBe(815);

    const exactFour = layoutTabStaff({
      staff,
      chords: line.chords,
      lyrics: line.lyrics,
      steps: 0,
      lyricSize: 16,
      availableWidth: 815,
    });
    expect(exactFour.rows.map((row) => row.measureCount)).toEqual([4]);
    expect(exactFour.rows[0].scale).toBe(1);

    const threePlusOne = layoutTabStaff({
      staff,
      chords: line.chords,
      lyrics: line.lyrics,
      steps: 0,
      lyricSize: 16,
      availableWidth: 814,
    });
    expect(threePlusOne.rows.map((row) => row.measureCount)).toEqual([3, 1]);
    expect(threePlusOne.rows.every((row) => row.scale === 1)).toBe(true);
    expect(threePlusOne.rows.every((row) => row.renderedLabelWidth + row.renderedBodyWidth <= 814)).toBe(true);

    const twoByTwo = layoutTabStaff({
      staff,
      chords: line.chords,
      lyrics: line.lyrics,
      steps: 0,
      lyricSize: 16,
      availableWidth: 460,
    });
    expect(twoByTwo.rows.map((row) => row.measureCount)).toEqual([2, 2]);
    expect(twoByTwo.rows.every((row) => row.scale === 1)).toBe(true);
    expect(twoByTwo.rows[0].chords.map((chord) => chord.name)).toEqual(['Am', 'G']);
    expect(twoByTwo.rows[1].chords.map((chord) => chord.name)).toEqual(['C', 'F']);
    expect(twoByTwo.rows[0].lyricTokens.map((token) => token.text)).toEqual([
      '1', '&', '2', '&', '3', '&', '4', '&', '1', '&', '2', '&', '3', '&', '4', '&',
    ]);
    expect(twoByTwo.rows[1].lyricTokens.map((token) => token.text)).toEqual([
      '1', '&', '2', '&', '3', '&', '4', '&', '1', '&', '2', '&', '3', '&', '4', '&',
    ]);
    expect(twoByTwo.rows[1].lyricTokens[0].x).toBe(metrics.padX);

    const onePerRow = layoutTabStaff({
      staff,
      chords: line.chords,
      lyrics: line.lyrics,
      steps: 0,
      lyricSize: 16,
      availableWidth: 340,
    });
    expect(onePerRow.rows.map((row) => row.measureCount)).toEqual([1, 1, 1, 1]);
    expect(onePerRow.rows.every((row) => row.scale === 1)).toBe(true);
    expect(onePerRow.rows.map((row) => row.chords.map((chord) => chord.name))).toEqual([
      ['Am'],
      ['G'],
      ['C'],
      ['F'],
    ]);

    const narrowerThanOneBar = layoutTabStaff({
      staff,
      chords: line.chords,
      lyrics: line.lyrics,
      steps: 0,
      lyricSize: 16,
      availableWidth: 180,
    });
    expect(narrowerThanOneBar.rows.map((row) => row.measureCount)).toEqual([1, 1, 1, 1]);
    expect(narrowerThanOneBar.rows.every((row) => row.scale < 1)).toBe(true);
    for (const row of narrowerThanOneBar.rows) {
      expect(row.renderedLabelWidth + row.renderedBodyWidth).toBeCloseTo(180, 5);
    }
  });

  it('scales a single wide bar down to fit availableWidth rather than overflowing', () => {
    const [line] = prepareReaderLines([{
      type: 'tab',
      lines: [
        'e|---0---2---3---5---7---8---10---12---|',
        'B|-------------------------------------|',
        'G|-------------------------------------|',
        'D|-------------------------------------|',
        'A|-------------------------------------|',
        'E|-------------------------------------|',
      ],
    }]);
    const layout = layoutTabStaff({
      staff: line.staff!,
      steps: 0,
      lyricSize: 16,
      availableWidth: 300,
    });
    expect(layout.rows).toHaveLength(1);
    expect(layout.rows[0].scale).toBeLessThan(1);
    expect(layout.rows[0].renderedLabelWidth + layout.rows[0].renderedBodyWidth).toBeCloseTo(300, 5);
    expect(layout.rows[0].renderedBodyWidth).toBeCloseTo(259, 5);
  });

  it('moves a chord placed on a split barline to the start of the wrapped next row', () => {
    const [line] = prepareReaderLines([
      {
        type: 'chords',
        chords: [
          { chord: 'Am', position: 2 },
          // Column 15 is Bar 0's closing barline right before Bar 1 starts at column 16.
          { chord: 'G', position: 17 },
        ],
      },
      { type: 'lyrics', text: 'e|---0---0---0---|---3---3---3---|' },
      { type: 'lyrics', text: 'B|---1---1---1---|---0---0---0---|' },
      { type: 'lyrics', text: 'G|---2---2---2---|---0---0---0---|' },
      { type: 'lyrics', text: 'D|---2---2---2---|---0---0---0---|' },
      { type: 'lyrics', text: 'A|---0-----------|---2-----------|' },
      { type: 'lyrics', text: 'E|---------------|---3-----------|' },
    ]);
    const layout = layoutTabStaff({
      staff: line.staff!,
      chords: line.chords,
      steps: 0,
      lyricSize: 16,
      availableWidth: 300,
    });
    expect(layout.rows).toHaveLength(2);
    expect(layout.rows[0].chords.map((chord) => chord.name)).toEqual(['Am']);
    expect(layout.rows[1].chords.map((chord) => chord.name)).toEqual(['G']);
    expect(layout.rows[1].chords[0].x).toBe(layout.metrics.padX);
  });

  it('accounts for widened and negative transposed marks when wrapping rows', () => {
    const [line] = prepareReaderLines([{
      type: 'tab',
      lines: [
        'e|-0h1-0h1---(0)|-0h1-0h1---(0)|',
        'B|--------------|--------------|',
        'G|--------------|--------------|',
        'D|--------------|--------------|',
        'A|--------------|--------------|',
        'E|--------------|--------------|',
      ],
    }]);
    const layout = layoutTabStaff({
      staff: line.staff!,
      steps: -2,
      lyricSize: 16,
      availableWidth: 320,
    });
    expect(layout.rows).toHaveLength(2);
    for (const row of layout.rows) {
      expect(row.strings[0].marks.map((mark) => mark.text)).toEqual(['-2', 'h', '-1', '-2', 'h', '-1', '(-2)']);
      expect(row.renderedLabelWidth + row.renderedBodyWidth).toBeLessThanOrEqual(320.001);
    }
  });
});

describe('TabStaff wrapped markup and CSS', () => {
  it('renders wrapped rows with repeated string labels, count rows, barlines, and transposed chords', () => {
    const [line] = prepareReaderLines(fourBarIntroSource);
    const markup = renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: 2,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
      availableWidth: 460,
    }));

    expect(markup).not.toContain('tab-scroll');
    expect(markup).not.toContain('min-width:');
    expect(markup.match(/class="tab-layout"/g)?.length).toBe(2);
    expect(markup.match(/class="tab-svg"/g)?.length).toBe(2);

    const rails = [...markup.matchAll(/class="tab-label-rail"[^>]*>(.*?)<\/div>/g)].map((match) =>
      [...match[1].matchAll(/>([^<]+)<\/span>/g)].map((span) => span[1]),
    );
    expect(rails).toEqual([
      ['e', 'B', 'G', 'D', 'A', 'E'],
      ['e', 'B', 'G', 'D', 'A', 'E'],
    ]);

    const lyricRows = [...markup.matchAll(/class="tab-lyrics"[^>]*>(.*?)<\/div>/g)];
    expect(lyricRows).toHaveLength(2);
    expect(lyricRows[0][1]).toContain('>1<');
    expect(lyricRows[0][1]).toContain('>&amp;<');
    expect(lyricRows[1][1]).toContain('>1<');
    expect(lyricRows[1][1]).toContain('>&amp;<');

    const chordRows = [...markup.matchAll(/class="chords tab-chords"[^>]*>(.*?)<\/div>/g)].map((match) =>
      [...match[1].matchAll(/>([^<]+)<\/button>/g)].map((button) => button[1]),
    );
    expect(chordRows).toEqual([
      ['Bm', 'A'],
      ['D', 'G'],
    ]);

    const svgs = [...markup.matchAll(/<svg class="tab-svg"[\s\S]*?<\/svg>/g)].map((match) => match[0]);
    expect(svgs).toHaveLength(2);
    expect(svgs[0].match(/class="tab-bar"/g)?.length).toBe(2);
    expect(svgs[1].match(/class="tab-bar"/g)?.length).toBe(2);
    expect(markup.match(/class="tab-repeat"/g)?.length).toBe(1);
    expect(markup).toContain('>x2<');
  });

  it('keeps unsynced captions once while repeating synced count rows placed above the staff', () => {
    const [syncedAbove] = prepareReaderLines([
      { type: 'lyrics', text: '  1 & 2 & 3 & 4 & 1 & 2 & 3 & 4 &' },
      { type: 'lyrics', text: 'e|---0---0---0---|---3---3---3---|' },
      { type: 'lyrics', text: 'B|---1---1---1---|---0---0---0---|' },
      { type: 'lyrics', text: 'G|---2---2---2---|---0---0---0---|' },
      { type: 'lyrics', text: 'D|---2---2---2---|---0---0---0---|' },
      { type: 'lyrics', text: 'A|---0-----------|---2-----------|' },
      { type: 'lyrics', text: 'E|---------------|---3-----------|' },
    ]);
    const syncedMarkup = renderToStaticMarkup(createElement(TabStaff, {
      line: syncedAbove,
      steps: 0,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
      availableWidth: 300,
    }));
    expect(syncedMarkup.match(/class="tab-lyrics"/g)?.length).toBe(2);

    const [captionAbove] = prepareReaderLines([
      { type: 'lyrics', text: 'Play the intro quietly' },
      { type: 'lyrics', text: 'e|---0---0---0---|---3---3---3---|' },
      { type: 'lyrics', text: 'B|---1---1---1---|---0---0---0---|' },
      { type: 'lyrics', text: 'G|---2---2---2---|---0---0---0---|' },
      { type: 'lyrics', text: 'D|---2---2---2---|---0---0---0---|' },
      { type: 'lyrics', text: 'A|---0-----------|---2-----------|' },
      { type: 'lyrics', text: 'E|---------------|---3-----------|' },
    ]);
    const captionMarkup = renderToStaticMarkup(createElement(TabStaff, {
      line: captionAbove,
      steps: 0,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
      availableWidth: 300,
    }));
    expect(captionMarkup.match(/class="tab-layout"/g)?.length).toBe(2);
    expect(captionMarkup.match(/class="tab-caption"/g)?.length).toBe(1);
  });

  it('scales an oversized single-bar SVG via viewBox width/height attributes to fit', () => {
    const [line] = prepareReaderLines([{
      type: 'tab',
      lines: [
        'e|---0---2---3---5---7---8---10---12---|',
        'B|-------------------------------------|',
        'G|-------------------------------------|',
        'D|-------------------------------------|',
        'A|-------------------------------------|',
        'E|-------------------------------------|',
      ],
    }]);
    const markup = renderToStaticMarkup(createElement(TabStaff, {
      line,
      steps: 0,
      choose: () => undefined,
      lyricSize: 16,
      chordSize: 16,
      availableWidth: 300,
    }));
    const svgMatch = markup.match(
      /<svg class="tab-svg" viewBox="(\d+) 0 ([\d.]+) ([\d.]+)" width="([\d.]+)" height="([\d.]+)"/,
    );
    expect(svgMatch).not.toBeNull();
    const viewBoxWidth = Number(svgMatch![2]);
    const renderedWidth = Number(svgMatch![4]);
    const viewBoxHeight = Number(svgMatch![3]);
    const renderedHeight = Number(svgMatch![5]);
    expect(renderedWidth).toBeLessThan(viewBoxWidth);
    expect(renderedWidth).toBeCloseTo(259, 5);
    expect(renderedHeight / viewBoxHeight).toBeCloseTo(renderedWidth / viewBoxWidth, 5);
  });

  it('has no horizontal scrolling or overflow-x rules in tab CSS', () => {
    const css = readFileSync(new URL('./song-page.css', import.meta.url), 'utf8');
    expect(css).not.toMatch(/\.tab-scroll\b/);
    const tabRules = [...css.matchAll(/([^{}]*\.tab-[^{}]*)\{([^}]*)\}/g)];
    expect(tabRules.length).toBeGreaterThan(0);
    for (const [, selector, body] of tabRules) {
      expect(`${selector.trim()} { ${body} }`).not.toMatch(/\boverflow-x\s*:/i);
      expect(`${selector.trim()} { ${body} }`).not.toMatch(/\bscrollbar-/i);
    }
    const svgRule = tabRules.find(([, selector]) => selector.includes('.tab-svg'));
    expect(svgRule?.[2]).toContain('max-width:100%');
    expect(svgRule?.[2]).not.toContain('max-width:none');
  });
});
