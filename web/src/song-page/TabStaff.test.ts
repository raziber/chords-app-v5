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
    expect(markup).not.toContain('---------------15');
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
