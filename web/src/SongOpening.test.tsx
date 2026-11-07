import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { SongOpening } from './SongOpening';

describe('song opening feedback', () => {
  it('announces the selected song without presenting the spinner as content', () => {
    const html = renderToStaticMarkup(createElement(SongOpening, { song: { id: '1', title: 'Song title', artist: 'Artist name' } }));
    expect(html).toContain('role="status"');
    expect(html).toContain('aria-live="polite"');
    expect(html).toContain('Opening song');
    expect(html).toContain('Song title');
    expect(html).toContain('Artist name');
    expect(html).toContain('aria-hidden="true"');
  });
});
