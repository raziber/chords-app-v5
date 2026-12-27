import { describe, expect, it } from 'vitest';
import { SongCover, validAlbumCoverUrl } from './SongCover';
import { ArtistCover } from './ArtistCover';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';

describe('validAlbumCoverUrl', () => {
  it('accepts web image URLs', () => {
    expect(validAlbumCoverUrl('https://cdn.example.com/cover.jpg')).toBe('https://cdn.example.com/cover.jpg');
  });

  it('rejects missing, malformed, and non-web URLs', () => {
    expect(validAlbumCoverUrl()).toBeUndefined();
    expect(validAlbumCoverUrl('not a URL')).toBeUndefined();
    expect(validAlbumCoverUrl('javascript:alert(1)')).toBeUndefined();
  });
});

describe('artwork first paint', () => {
  it('hides real song and artist image pixels until ready on a neutral backing', () => {
    const url = 'https://example.com/fixture.png';
    for (const markup of [
      renderToStaticMarkup(createElement(SongCover, {id:'synthetic',title:'Fictional',url})),
      renderToStaticMarkup(createElement(ArtistCover, {artist:'Fictional',url})),
    ]) {
      expect(markup).toContain('cover-image');
      expect(markup).toContain('visibility:hidden');
      expect(markup).not.toContain('cover-generative');
      expect(markup).toContain(url);
    }
    const css = readFileSync(new URL('./SongCover.css', import.meta.url), 'utf8');
    expect(css).toMatch(/\.cover\.cover-image,\s*\.artist-cover\.cover-image\s*\{[^}]*background:\s*var\(--surface, #14171f\)/s);
  });
  it('retains deterministic placeholders for songs with no art', () => {
    const markup=renderToStaticMarkup(createElement(SongCover,{id:'synthetic',title:'Fictional'}));
    expect(markup).toContain('cover-generative');
    expect(markup).toContain('cover-letter');
    expect(markup).not.toContain('cover-image');
  });
});
