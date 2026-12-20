import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TabStaff, transposeTabMark } from './TabStaff';
import { prepareReaderLines } from './tabParse';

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
});
