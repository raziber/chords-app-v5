import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { ArtistCover } from './ArtistCover';
import { PlaylistCover } from './PlaylistCover';
import { SongCover } from './SongCover';
import {
  artistCoverSeed,
  coverCache,
  coverCacheKey,
  coverInitial,
  createCoverCache,
  createRng,
  DEFAULT_COVER_SIZE,
  generateCoverPalette,
  hashString,
  LARGE_COVER_SIZE,
  paletteFallbackGradient,
  playlistCoverSeed,
  renderCoverDataUrl,
  renderCoverPixels,
  scheduleCoverDataUrl,
  songCoverSeed,
} from './generativeCover';

const songCoverSource: string = readFileSync(new URL('./SongCover.tsx', import.meta.url), 'utf8');
const playlistCoverSource: string = readFileSync(new URL('./PlaylistCover.tsx', import.meta.url), 'utf8');
const useGenerativeCoverSource: string = readFileSync(new URL('./useGenerativeCover.ts', import.meta.url), 'utf8');
const songCoverCss: string = readFileSync(new URL('./SongCover.css', import.meta.url), 'utf8');

afterEach(() => {
  coverCache.clear();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('generativeCover deterministic engine', () => {
  it('hashes, generates palettes, and renders pixels deterministically for the same seed', () => {
    const seed = songCoverSeed({ title: 'Get Lucky', artist: 'Daft Punk', album: 'Random Access Memories' });
    expect(hashString('Daft Punk')).toBe(hashString('Daft Punk'));
    expect(createRng(42).next()).toBe(createRng(42).next());
    expect(generateCoverPalette(seed.themeId)).toEqual(generateCoverPalette(seed.themeId));
    expect(paletteFallbackGradient(seed)).toBe(paletteFallbackGradient(seed));

    const first = renderCoverPixels(seed, 32);
    const second = renderCoverPixels(seed, 32);
    expect(first).toHaveLength(32 * 32 * 4);
    expect(Array.from(first)).toEqual(Array.from(second));
  });

  it('shares theme across songs on the same artist+album while varying song geometry', () => {
    const trackA = songCoverSeed({
      id: 'track-1',
      title: 'Instant Crush',
      artist: 'Daft Punk',
      album: 'Random Access Memories',
    });
    const trackB = songCoverSeed({
      id: 'track-2',
      title: 'Get Lucky',
      artist: '  daft   punk ',
      album: 'random access memories',
    });
    const otherAlbum = songCoverSeed({
      id: 'track-3',
      title: 'One More Time',
      artist: 'Daft Punk',
      album: 'Discovery',
    });

    expect(trackA.themeId).toBe(trackB.themeId);
    expect(trackA.geometryId).not.toBe(trackB.geometryId);
    expect(generateCoverPalette(trackA.themeId)).toEqual(generateCoverPalette(trackB.themeId));
    expect(trackA.themeId).not.toBe(otherAlbum.themeId);

    const pixelsA = renderCoverPixels(trackA, 32);
    const pixelsB = renderCoverPixels(trackB, 32);
    expect(Array.from(pixelsA)).not.toEqual(Array.from(pixelsB));
  });

  it('seeds playlists and artists by themselves with normalized identity', () => {
    const plA = playlistCoverSeed({ id: 'set-1', name: 'Campfire' });
    const plB = playlistCoverSeed({ id: '  SET-1 ', name: 'Renamed' });
    const plC = playlistCoverSeed({ id: 'set-2', name: 'Campfire' });
    expect(plA.themeId).toBe(plA.geometryId);
    expect(plA).toEqual(plB);
    expect(plA).not.toEqual(plC);

    const artistA = artistCoverSeed('The Beatles');
    const artistB = artistCoverSeed('  the   beatles ');
    const artistC = artistCoverSeed('Pink Floyd');
    expect(artistA.themeId).toBe(artistA.geometryId);
    expect(artistA).toEqual(artistB);
    expect(artistA).not.toEqual(artistC);
  });

  it('extracts display initials safely for ASCII, Hebrew, and surrogate pairs', () => {
    expect(coverInitial('  wonderwall')).toBe('W');
    expect(coverInitial('אקדח')).toBe('א');
    expect(coverInitial('🎸 Acoustic')).toBe('🎸');
    expect(coverInitial('   ')).toBe('');
  });

  it('evicts least-recently-used entries from the bounded cover cache', () => {
    const cache = createCoverCache(2);
    cache.set('a', 'data:a');
    cache.set('b', 'data:b');
    expect(cache.get('a')).toBe('data:a');
    cache.set('c', 'data:c');

    expect(cache.size()).toBe(2);
    expect(cache.has('b')).toBe(false);
    expect(cache.has('a')).toBe(true);
    expect(cache.has('c')).toBe(true);
  });

  it('renders canvas data URLs lazily on idle, deduplicates concurrent jobs, caches results, and supports cancellation', () => {
    vi.useFakeTimers();
    const putImageData = vi.fn();
    const toDataURL = vi.fn(() => 'data:image/png;base64,FAKECOVER');
    const fakeCanvas = {
      width: 0,
      height: 0,
      getContext: vi.fn((kind: string) =>
        kind === '2d'
          ? {
              createImageData: (width: number, height: number) => ({
                data: new Uint8ClampedArray(width * height * 4),
              }),
              putImageData,
            }
          : null,
      ),
      toDataURL,
    };
    vi.stubGlobal('document', {
      createElement: vi.fn((tag: string) => (tag === 'canvas' ? fakeCanvas : undefined)),
    });

    const localCache = createCoverCache(4);
    const directSeed = songCoverSeed({ title: 'Blackbird', artist: 'The Beatles' });
    expect(renderCoverDataUrl(directSeed, 32, localCache)).toBe('data:image/png;base64,FAKECOVER');
    expect(renderCoverDataUrl(directSeed, 32, localCache)).toBe('data:image/png;base64,FAKECOVER');
    expect(putImageData).toHaveBeenCalledTimes(1);

    const idleSeed = playlistCoverSeed({ id: 'pl-idle', name: 'Evening Set' });
    const listener1 = vi.fn();
    const listener2 = vi.fn();
    scheduleCoverDataUrl(idleSeed, 32, listener1);
    scheduleCoverDataUrl(idleSeed, 32, listener2);
    expect(listener1).not.toHaveBeenCalled();
    expect(listener2).not.toHaveBeenCalled();

    vi.advanceTimersByTime(32);
    expect(listener1).toHaveBeenCalledWith('data:image/png;base64,FAKECOVER');
    expect(listener2).toHaveBeenCalledWith('data:image/png;base64,FAKECOVER');
    expect(putImageData).toHaveBeenCalledTimes(2);
    expect(coverCache.has(coverCacheKey(idleSeed, 32))).toBe(true);

    const syncListener = vi.fn();
    scheduleCoverDataUrl(idleSeed, 32, syncListener);
    expect(syncListener).toHaveBeenCalledWith('data:image/png;base64,FAKECOVER');
    expect(putImageData).toHaveBeenCalledTimes(2);

    const cancelledSeed = artistCoverSeed('Cancelled Artist');
    const cancelledListener = vi.fn();
    const cancel = scheduleCoverDataUrl(cancelledSeed, 32, cancelledListener);
    cancel();
    vi.advanceTimersByTime(32);
    expect(cancelledListener).not.toHaveBeenCalled();
    expect(putImageData).toHaveBeenCalledTimes(2);
  });
});

describe('generative cover UI wiring', () => {
  it('renders SongCover with generative artwork and centered initial letter when album art is absent', () => {
    const seed = songCoverSeed({
      id: 'song-1',
      title: 'Lanterns at Dawn',
      artist: 'The Paper Moons',
      album: 'Night Skies',
    });
    const uncached = renderToStaticMarkup(
      createElement(SongCover, {
        id: 'song-1',
        title: 'Lanterns at Dawn',
        artist: 'The Paper Moons',
        album: 'Night Skies',
      }),
    );
    expect(uncached).toContain('cover-generative');
    expect(uncached).toContain('<span class="cover-letter">L</span>');
    expect(uncached).not.toContain('var(--accent)');

    coverCache.set(coverCacheKey(seed, DEFAULT_COVER_SIZE), 'data:image/png;base64,SONGART');
    const cached = renderToStaticMarkup(
      createElement(SongCover, {
        id: 'song-1',
        title: 'Lanterns at Dawn',
        artist: 'The Paper Moons',
        album: 'Night Skies',
      }),
    );
    expect(cached).toContain('<img class="cover-art" src="data:image/png;base64,SONGART"');
    expect(cached).toContain('<span class="cover-letter">L</span>');

    const withRemote = renderToStaticMarkup(
      createElement(SongCover, {
        id: 'song-1',
        title: 'Lanterns at Dawn',
        artist: 'The Paper Moons',
        url: 'https://example.com/cover.jpg',
      }),
    );
    expect(withRemote).toContain('<img src="https://example.com/cover.jpg"');
    expect(withRemote).not.toContain('cover-generative');
    expect(withRemote).not.toContain('cover-letter');
  });

  it('renders PlaylistCover with playlist-seeded generative artwork and centered letter when empty', () => {
    const playlist = { id: 'road-trip', name: 'Road Trip', kind: 'user' as const };
    const seed = playlistCoverSeed({ id: playlist.id, name: playlist.name });
    coverCache.set(coverCacheKey(seed, LARGE_COVER_SIZE), 'data:image/png;base64,PLART');

    const markup = renderToStaticMarkup(
      createElement(PlaylistCover, { playlist, songs: [], size: 'large' }),
    );
    expect(markup).toContain('playlist-cover-large');
    expect(markup).toContain('cover-generative');
    expect(markup).toContain('<img class="cover-art" src="data:image/png;base64,PLART"');
    expect(markup).toContain('<span class="cover-letter">R</span>');

    const likedMarkup = renderToStaticMarkup(
      createElement(PlaylistCover, {
        playlist: { id: 'liked', name: 'Liked Songs', kind: 'liked' },
        songs: [],
      }),
    );
    expect(likedMarkup).toContain('playlist-cover-liked');
    expect(likedMarkup).not.toContain('cover-generative');
  });

  it('renders ArtistCover with artist-seeded generative artwork and centered initial letter', () => {
    const seed = artistCoverSeed('Daft Punk');
    coverCache.set(coverCacheKey(seed, DEFAULT_COVER_SIZE), 'data:image/png;base64,ARTISTART');

    const generative = renderToStaticMarkup(
      createElement(ArtistCover, { artist: 'Daft Punk', className: 'song-page-artist-avatar' }),
    );
    expect(generative).toContain('artist-cover song-page-artist-avatar cover-generative');
    expect(generative).toContain('<img class="cover-art" src="data:image/png;base64,ARTISTART"');
    expect(generative).toContain('<span class="cover-letter">D</span>');

    const withPhoto = renderToStaticMarkup(
      createElement(ArtistCover, {
        artist: 'Daft Punk',
        url: 'https://example.com/daft.jpg',
        className: 'song-page-artist-avatar',
      }),
    );
    expect(withPhoto).toContain('<img src="https://example.com/daft.jpg"');
    expect(withPhoto).not.toContain('cover-generative');
    expect(withPhoto).not.toContain('cover-letter');
  });

  it('replaces placeholderGradient with lazy IntersectionObserver + centered letter styling', () => {
    expect(songCoverSource).not.toContain('placeholderGradient');
    expect(playlistCoverSource).not.toContain('placeholderGradient');
    expect(useGenerativeCoverSource).toContain('IntersectionObserver');
    expect(useGenerativeCoverSource).toContain('scheduleCoverDataUrl');
    expect(songCoverCss).toMatch(/\.cover-generative\s*\{[^}]*display:\s*grid;[^}]*place-items:\s*center;/);
    expect(songCoverCss).toMatch(/\.cover-generative\s*>\s*\.cover-art\s*\{[^}]*position:\s*absolute;[^}]*inset:\s*0;/);
    expect(songCoverCss).toMatch(/\.cover-generative\s*>\s*\.cover-letter\s*\{[^}]*position:\s*relative;[^}]*z-index:\s*1;/);
  });
});
