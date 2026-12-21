import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { SavedArtist, Song } from '../types';
import { ArtistCombobox } from './ArtistCombobox';
import {
  aggregateExistingArtists,
  buildArtistComboboxOptions,
  createArtistSearchController,
  formatArtistSuggestionMeta,
  normalizeArtistQuery,
  resolveArtistComboboxKey,
  safeArtistPhotoUrl,
  type ArtistSearchState,
} from './artistSearch';

const comboboxSource: string = readFileSync(new URL('./ArtistCombobox.tsx', import.meta.url), 'utf8');
const createCssSource: string = readFileSync(new URL('./create-song.css', import.meta.url), 'utf8');

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

afterEach(() => {
  vi.useRealTimers();
});

describe('artist search normalization and aggregation', () => {
  it('normalizes accents, punctuation, casing, and Hebrew consistently and validates photo URLs', () => {
    expect(normalizeArtistQuery('  Beyoncé — Knowlés  ')).toBe('beyonce knowles');
    expect(normalizeArtistQuery('אביתר   בנאי')).toBe('אביתר בנאי');
    expect(safeArtistPhotoUrl('https://cdn.example.com/artist.jpg')).toBe('https://cdn.example.com/artist.jpg');
    expect(safeArtistPhotoUrl('javascript:alert(1)')).toBeUndefined();
    expect(safeArtistPhotoUrl('not-a-url')).toBeUndefined();
  });

  it('merges saved artists, library songs, and catalog search results without double-counting song IDs', () => {
    const savedArtists: SavedArtist[] = [
      { key: 'daft punk', name: 'Daft Punk' },
      { key: 'the paper moons', name: 'The Paper Moons' },
    ];
    const librarySongs: Song[] = [
      {
        id: 'song-1',
        title: 'Get Lucky',
        artist: 'daft punk',
        artist_cover_url: 'https://cdn.example.com/daft.jpg',
      },
      {
        id: 'user-1',
        title: 'My Sketch',
        artist: 'Original',
        user_owned: true,
        status: 'published',
      },
      {
        id: 'user-2',
        title: 'My Custom Artist Song',
        artist: 'Daft Acoustic',
        user_owned: true,
        status: 'draft',
      },
    ];
    const catalogSongs: Song[] = [
      {
        id: 'song-1',
        title: 'Get Lucky',
        artist: 'Daft Punk',
        artist_cover_url: 'https://cdn.example.com/daft.jpg',
      },
      {
        id: 'song-2',
        title: 'Instant Crush',
        artist: 'Daft Punk',
      },
      {
        id: 'song-3',
        title: 'Daft Song Title Only',
        artist: 'Unrelated Band',
      },
    ];

    const matches = aggregateExistingArtists({
      savedArtists,
      librarySongs,
      catalogSongs,
      query: 'daft',
    });

    expect(matches).toEqual([
      {
        key: 'daft punk',
        name: 'Daft Punk',
        songCount: 2,
        photoUrl: 'https://cdn.example.com/daft.jpg',
        saved: true,
        source: 'both',
      },
      {
        key: 'daft acoustic',
        name: 'Daft Acoustic',
        songCount: 1,
        saved: false,
        source: 'library',
      },
    ]);

    // Default user-owned "Original" placeholder is excluded from suggestions.
    const originalMatches = aggregateExistingArtists({
      savedArtists,
      librarySongs,
      catalogSongs,
      query: 'original',
    });
    expect(originalMatches).toEqual([]);

    // Empty query lists only known library artists (saved artists first), not catalog-only entries.
    const emptyMatches = aggregateExistingArtists({
      savedArtists,
      librarySongs,
      catalogSongs,
      query: '',
    });
    expect(emptyMatches.map((entry) => entry.name)).toEqual([
      'Daft Punk',
      'The Paper Moons',
      'Daft Acoustic',
    ]);
  });

  it('builds combobox options with a free-text new artist option unless an exact match exists', () => {
    const suggestions = aggregateExistingArtists({
      savedArtists: [{ key: 'radiohead', name: 'Radiohead' }],
      librarySongs: [{ id: 's1', title: 'Creep', artist: 'Radiohead' }],
      query: 'Radio',
    });

    const withNew = buildArtistComboboxOptions(suggestions, 'Radio');
    expect(withNew).toEqual([
      { kind: 'existing', artist: suggestions[0] },
      { kind: 'new', name: 'Radio' },
    ]);

    const exact = buildArtistComboboxOptions(suggestions, 'radiohead');
    expect(exact).toEqual([{ kind: 'existing', artist: suggestions[0] }]);

    const brandNew = buildArtistComboboxOptions([], 'Brand New Band');
    expect(brandNew).toEqual([{ kind: 'new', name: 'Brand New Band' }]);

    expect(buildArtistComboboxOptions([], '   ')).toEqual([]);
  });

  it('formats suggestion metadata cleanly for saved and catalog artists', () => {
    expect(formatArtistSuggestionMeta({ key: 'a', name: 'A', songCount: 3, saved: true, source: 'both' })).toBe('Saved · 3 songs');
    expect(formatArtistSuggestionMeta({ key: 'a', name: 'A', songCount: 1, saved: false, source: 'catalog' })).toBe('1 song');
    expect(formatArtistSuggestionMeta({ key: 'a', name: 'A', songCount: 0, saved: true, source: 'library' })).toBe('Saved artist');
  });
});

describe('artist combobox keyboard navigation', () => {
  it('supports ArrowDown/ArrowUp wrapping, Enter selection, Escape dismissal, and Tab pass-through', () => {
    expect(resolveArtistComboboxKey({ key: 'ArrowDown', open: false, activeIndex: -1, optionCount: 3 })).toEqual({
      type: 'open',
      activeIndex: 0,
    });
    expect(resolveArtistComboboxKey({ key: 'ArrowUp', open: false, activeIndex: -1, optionCount: 3 })).toEqual({
      type: 'open',
      activeIndex: 2,
    });
    expect(resolveArtistComboboxKey({ key: 'ArrowDown', open: true, activeIndex: 2, optionCount: 3 })).toEqual({
      type: 'highlight',
      activeIndex: 0,
    });
    expect(resolveArtistComboboxKey({ key: 'ArrowUp', open: true, activeIndex: 0, optionCount: 3 })).toEqual({
      type: 'highlight',
      activeIndex: 2,
    });
    expect(resolveArtistComboboxKey({ key: 'Enter', open: true, activeIndex: 1, optionCount: 3 })).toEqual({
      type: 'select',
      index: 1,
    });
    expect(resolveArtistComboboxKey({ key: 'Enter', open: true, activeIndex: -1, optionCount: 3 })).toEqual({
      type: 'none',
    });
    expect(resolveArtistComboboxKey({ key: 'Escape', open: true, activeIndex: 1, optionCount: 3 })).toEqual({
      type: 'close',
      preventDefault: true,
    });
    expect(resolveArtistComboboxKey({ key: 'Tab', open: true, activeIndex: 1, optionCount: 3 })).toEqual({
      type: 'close',
      preventDefault: false,
    });
  });
});

describe('debounced artist catalog search controller', () => {
  it('debounces rapid typing, aborts stale requests, ignores out-of-order responses, and keeps useful results visible while loading', async () => {
    vi.useFakeTimers();
    const first = deferred<Song[]>();
    const second = deferred<Song[]>();
    const calls: Array<{ query: string; signal?: AbortSignal }> = [];
    const searchCatalog = vi.fn((query: string, signal?: AbortSignal) => {
      calls.push({ query, signal });
      return calls.length === 1 ? first.promise : second.promise;
    });
    const states: ArtistSearchState[] = [];
    const controller = createArtistSearchController({
      searchCatalog,
      onState: (next) => states.push(next),
      debounceMs: 200,
    });

    // Rapid typing coalesces into a single debounced call.
    controller.query('ra', true);
    vi.advanceTimersByTime(100);
    controller.query('rad', true);
    vi.advanceTimersByTime(199);
    expect(searchCatalog).not.toHaveBeenCalled();

    vi.advanceTimersByTime(1);
    expect(searchCatalog).toHaveBeenCalledTimes(1);
    expect(calls[0].query).toBe('rad');
    expect(states.at(-1)).toEqual({ catalogSongs: [], searching: true });

    // Resolve first search so useful results are visible.
    const radSongs: Song[] = [{ id: 's1', title: 'Creep', artist: 'Radiohead' }];
    first.resolve(radSongs);
    await Promise.resolve();
    expect(states.at(-1)).toEqual({ catalogSongs: radSongs, searching: false });

    // Trigger replacement query; previous results remain visible while loading.
    controller.query('radio', true);
    vi.advanceTimersByTime(200);
    expect(searchCatalog).toHaveBeenCalledTimes(2);
    expect(states.at(-1)).toEqual({ catalogSongs: radSongs, searching: true });

    // Fire a third query before the second finishes: second request signal is aborted.
    const third = deferred<Song[]>();
    searchCatalog.mockImplementationOnce((query: string, signal?: AbortSignal) => {
      calls.push({ query, signal });
      return third.promise;
    });
    controller.query('radiohead', true);
    expect(calls[1].signal?.aborted).toBe(true);
    vi.advanceTimersByTime(200);
    expect(searchCatalog).toHaveBeenCalledTimes(3);

    // Late resolution of stale second request is ignored.
    second.resolve([{ id: 'stale', title: 'Stale', artist: 'Stale Artist' }]);
    await Promise.resolve();
    expect(states.at(-1)?.catalogSongs).toEqual(radSongs);

    const finalSongs: Song[] = [
      { id: 's1', title: 'Creep', artist: 'Radiohead' },
      { id: 's2', title: 'Karma Police', artist: 'Radiohead' },
    ];
    third.resolve(finalSongs);
    await Promise.resolve();
    expect(states.at(-1)).toEqual({ catalogSongs: finalSongs, searching: false });

    // Emptying input clears catalog results without issuing a network request.
    controller.query('', true);
    expect(states.at(-1)).toEqual({ catalogSongs: [], searching: false });
    expect(searchCatalog).toHaveBeenCalledTimes(3);

    controller.dispose();
  });

  it('skips remote search when disabled (e.g. signed out) or shorter than 2 characters', () => {
    vi.useFakeTimers();
    const searchCatalog = vi.fn(async () => []);
    const controller = createArtistSearchController({
      searchCatalog,
      onState: () => undefined,
      debounceMs: 200,
    });

    controller.query('d', true);
    controller.query('daft', false);
    vi.advanceTimersByTime(500);
    expect(searchCatalog).not.toHaveBeenCalled();

    controller.dispose();
  });
});

describe('ArtistCombobox accessibility and layout invariants', () => {
  it('renders ARIA combobox attributes and enforces overflow-safe monospace styling', () => {
    const markup = renderToStaticMarkup(
      createElement(ArtistCombobox, {
        id: 'create-song-artist',
        value: 'Daft',
        onChange: () => undefined,
        savedArtists: [{ key: 'daft punk', name: 'Daft Punk' }],
      }),
    );

    expect(markup).toContain('id="create-song-artist"');
    expect(markup).toContain('role="combobox"');
    expect(markup).toContain('aria-autocomplete="list"');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('autoComplete="off"');

    expect(comboboxSource).toContain('role="listbox"');
    expect(comboboxSource).toContain('role="option"');
    expect(comboboxSource).toContain('aria-selected={isActive}');
    expect(comboboxSource).toContain('aria-activedescendant={activeOptionId}');
    expect(comboboxSource).toContain('Use “{option.name}” as new artist');

    expect(createCssSource).toMatch(/\.create-artist-listbox\s*\{[^}]*overflow-x:\s*hidden;/);
    expect(createCssSource).toMatch(/\.create-artist-option\s*\{[^}]*min-width:\s*0;/);
    expect(createCssSource).toMatch(/\.create-artist-option-name\s*\{[^}]*text-overflow:\s*ellipsis;/);
  });
});
