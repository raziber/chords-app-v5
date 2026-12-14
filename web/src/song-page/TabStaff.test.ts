import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { TabStaff } from './TabStaff';
import { prepareReaderLines } from './tabParse';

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
});
