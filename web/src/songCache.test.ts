import { describe, expect, it, vi } from 'vitest';
import {
  canPrefetchPersonalSong,
  createSongCache,
  DEFAULT_SONG_CACHE_MAX_ENTRIES,
  openSongWithCache,
  songsContentEqual,
  songStubFromLoaded,
  type SongLoadServices,
} from './songCache';
import type { Song } from './types';

function deferred<T>() {
  let resolve!: (value: T | PromiseLike<T>) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const fullSong = (id: string, overrides: Partial<Song> = {}): Song => ({
  id,
  title: `Song ${id}`,
  artist: 'Artist',
  sections: [{ name: 'Verse', lines: [{ type: 'lyrics', text: `Lyrics for ${id}` }] }],
  ...overrides,
});

const stubSong = (id: string, overrides: Partial<Song> = {}): Song => ({
  id,
  title: `Song ${id}`,
  artist: 'Artist',
  ...overrides,
});

describe('songCache', () => {
  it('returns undefined on miss and hits by canonical id, normalized source_url, and stub alias', () => {
    const cache = createSongCache();
    const url = 'https://tabs.ultimate-guitar.com/tab/artist/song-chords-42';
    const loaded = fullSong('canonical-42', { source_url: url });
    const personal = fullSong('canonical-42', {
      source_url: url,
      sections: [{ name: 'Verse', lines: [{ type: 'lyrics', text: 'Edited' }] }],
    });

    expect(cache.get('canonical-42')).toBeUndefined();

    cache.set({
      song: loaded,
      personal,
      personalLoaded: true,
      stub: stubSong('42', { source_url: `${url}/?utm_source=test#top` }),
      aliases: ['legacy-42'],
    });

    expect(cache.get('canonical-42')?.song).toEqual(loaded);
    expect(cache.get('canonical-42')?.personal).toEqual(personal);
    expect(cache.get(stubSong('42', { source_url: `${url}?ref=nav` }))?.song).toEqual(loaded);
    expect(cache.get('legacy-42')?.song).toEqual(loaded);
  });

  it('prevents provider stubs that share a numeric id with different URLs from colliding', () => {
    const cache = createSongCache();
    const tab4uUrl = 'https://www.tab4u.com/tabs/songs/241_song.html';
    const ugUrl = 'https://tabs.ultimate-guitar.com/tab/artist/song-241';

    cache.set({
      song: fullSong('241', { source_url: tab4uUrl }),
      personalLoaded: true,
    });

    expect(cache.get(stubSong('241', { source_url: tab4uUrl }))?.song.source_url).toBe(tab4uUrl);
    expect(cache.get(stubSong('241', { source_url: ugUrl }))).toBeUndefined();
  });

  it('evicts the least recently used entry and its URL aliases when exceeding capacity', () => {
    const cache = createSongCache(3);
    const urlA = 'https://tabs.ultimate-guitar.com/tab/a/song-1';
    const urlB = 'https://tabs.ultimate-guitar.com/tab/b/song-2';
    const urlC = 'https://tabs.ultimate-guitar.com/tab/c/song-3';
    const urlD = 'https://tabs.ultimate-guitar.com/tab/d/song-4';

    cache.set({ song: fullSong('a', { source_url: urlA }), personalLoaded: true });
    cache.set({ song: fullSong('b', { source_url: urlB }), personalLoaded: true });
    cache.set({ song: fullSong('c', { source_url: urlC }), personalLoaded: true });

    // Touch 'a' so 'b' becomes least recently used.
    expect(cache.get('a')?.song.id).toBe('a');

    cache.set({ song: fullSong('d', { source_url: urlD }), personalLoaded: true });

    expect(cache.size()).toBe(3);
    expect(cache.get('a')).toBeDefined();
    expect(cache.get('b')).toBeUndefined();
    expect(cache.get(stubSong('b', { source_url: urlB }))).toBeUndefined();
    expect(cache.get('c')).toBeDefined();
    expect(cache.get('d')).toBeDefined();
  });

  it('caps the default cache at 50 entries', () => {
    const cache = createSongCache();
    for (let i = 0; i < DEFAULT_SONG_CACHE_MAX_ENTRIES + 5; i += 1) {
      cache.set({ song: fullSong(`song-${i}`), personalLoaded: true });
    }
    expect(cache.size()).toBe(50);
    expect(cache.get('song-0')).toBeUndefined();
    expect(cache.get('song-4')).toBeUndefined();
    expect(cache.get('song-5')).toBeDefined();
    expect(cache.get(`song-${DEFAULT_SONG_CACHE_MAX_ENTRIES + 4}`)).toBeDefined();
  });

  it('updates and clears personal overlays, invalidates entries, and clears on sign-out', () => {
    const cache = createSongCache();
    const url = 'https://tabs.ultimate-guitar.com/tab/a/edit-1';
    const original = fullSong('edit-1', { source_url: url });
    const edited = fullSong('edit-1', {
      source_url: url,
      sections: [{ name: 'Chorus', lines: [{ type: 'lyrics', text: 'Custom lyrics' }] }],
    });

    cache.set({ song: original, personalLoaded: true });
    cache.setPersonal('edit-1', edited);
    expect(cache.get(stubSong('edit-1', { source_url: url }))?.personal).toEqual(edited);

    cache.setPersonal('edit-1', undefined);
    expect(cache.get('edit-1')?.personal).toBeUndefined();
    expect(cache.get('edit-1')?.personalLoaded).toBe(true);

    expect(cache.invalidate('edit-1')).toBe(true);
    expect(cache.get(stubSong('edit-1', { source_url: url }))).toBeUndefined();

    // Fallback original populates cache even if entry was previously cold.
    cache.setPersonal('edit-1', edited, original);
    expect(cache.get('edit-1')?.personal).toEqual(edited);

    const beforeClear = cache.clearGeneration();
    cache.clear();
    expect(cache.size()).toBe(0);
    expect(cache.clearGeneration()).toBe(beforeClear + 1);
  });

  it('compares song content structurally regardless of property insertion order', () => {
    const left = fullSong('1', { title: 'A', tonality: 'Am', capo: undefined });
    const right: Song = {
      tonality: 'Am',
      artist: 'Artist',
      title: 'A',
      id: '1',
      sections: [{ lines: [{ text: 'Lyrics for 1', type: 'lyrics' }], name: 'Verse' }],
    };
    expect(songsContentEqual(left, right)).toBe(true);
    expect(songsContentEqual(left, { ...right, tonality: 'Bm' })).toBe(false);
  });

  it('builds a compact history/queue stub that hits the cache on reopen', () => {
    const cache = createSongCache();
    const url = 'https://www.tab4u.com/tabs/songs/9_song.html';
    const loaded = fullSong('canonical-9', {
      source_url: url,
      tonality: 'Em',
      capo: 2,
      raw_content: '[Verse]\nEm\nHello',
      chord_shapes: { Em: [{ frets: [0, 2, 2, 0, 0, 0] }] },
      other_versions: [{ id: 10, type: 'Chords' }],
    });
    const providerStub = stubSong('9', { source_url: url, search_source: 'tab4u' });

    cache.set({ song: loaded, personalLoaded: true, stub: providerStub });

    const historyStub = songStubFromLoaded(loaded, providerStub);
    expect(historyStub.id).toBe('canonical-9');
    expect(historyStub.source_url).toBe(url);
    expect(historyStub.tonality).toBe('Em');
    expect(historyStub.capo).toBe(2);
    expect(historyStub.sections).toBeUndefined();
    expect(historyStub.raw_content).toBeUndefined();
    expect(historyStub.chord_shapes).toBeUndefined();
    expect(historyStub.other_versions).toBeUndefined();
    expect(cache.get(historyStub)?.song).toEqual(loaded);
  });
});

describe('openSongWithCache — cache hit and background revalidation', () => {
  it('renders synchronously on cache hit and skips view update when revalidated content is unchanged', async () => {
    const cache = createSongCache();
    const cachedSong = fullSong('s1');
    cache.set({ song: cachedSong, personalLoaded: true });

    const songDeferred = deferred<Song>();
    const personalDeferred = deferred<Song | undefined>();
    const services: SongLoadServices = {
      song: vi.fn(() => songDeferred.promise),
      songFromSource: vi.fn(),
      personalSong: vi.fn(() => personalDeferred.promise),
    };

    const onCacheHit = vi.fn();
    const onCacheMiss = vi.fn();
    const onSongLoaded = vi.fn();
    const onPersonalOverlay = vi.fn();
    const onRevalidated = vi.fn();

    const resultPromise = openSongWithCache({
      item: stubSong('s1'),
      demo: false,
      cache,
      services,
      isCurrent: () => true,
      onCacheHit,
      onCacheMiss,
      onSongLoaded,
      onPersonalOverlay,
      onRevalidated,
    });

    // Synchronous cache hit before network promises settle.
    expect(onCacheHit).toHaveBeenCalledTimes(1);
    expect(onCacheHit).toHaveBeenCalledWith({
      song: cachedSong,
      originalSong: cachedSong,
      personal: undefined,
    });
    expect(onCacheMiss).not.toHaveBeenCalled();

    const result = await resultPromise;
    expect(result.hit).toBe(true);
    expect(services.song).toHaveBeenCalledWith('s1');
    expect(services.personalSong).toHaveBeenCalledWith('s1');

    songDeferred.resolve(fullSong('s1'));
    personalDeferred.resolve(undefined);
    await result.settled;

    expect(onRevalidated).not.toHaveBeenCalled();
  });

  it('refreshes cache and updates view on background revalidation when content changed and update is non-disruptive', async () => {
    const cache = createSongCache();
    const original = fullSong('s2');
    const updated = fullSong('s2', {
      sections: [{ name: 'Verse', lines: [{ type: 'lyrics', text: 'Updated lyrics' }] }],
    });
    cache.set({ song: original, personalLoaded: true });

    const services: SongLoadServices = {
      song: vi.fn().mockResolvedValue(updated),
      songFromSource: vi.fn(),
      personalSong: vi.fn().mockResolvedValue(undefined),
    };
    const onRevalidated = vi.fn();

    const result = await openSongWithCache({
      item: stubSong('s2'),
      demo: false,
      cache,
      services,
      isCurrent: () => true,
      canApplyRevalidation: () => true,
      onCacheHit: vi.fn(),
      onSongLoaded: vi.fn(),
      onPersonalOverlay: vi.fn(),
      onRevalidated,
    });
    await result.settled;

    expect(cache.get('s2')?.song).toEqual(updated);
    expect(onRevalidated).toHaveBeenCalledTimes(1);
    expect(onRevalidated).toHaveBeenCalledWith({
      song: updated,
      originalSong: updated,
      personal: undefined,
    });
  });

  it('updates cache only without touching the view when user navigated away or applying would disrupt', async () => {
    const cache = createSongCache();
    const original = fullSong('s3');
    const updated = fullSong('s3', { tonality: 'Dm' });
    cache.set({ song: original, personalLoaded: true });

    const songMock = vi.fn().mockResolvedValue(updated);
    const services: SongLoadServices = {
      song: songMock,
      songFromSource: vi.fn(),
      personalSong: vi.fn().mockResolvedValue(undefined),
    };

    // Case 1: user scrolled down (disruptive).
    const onRevalidatedScrolled = vi.fn();
    const first = await openSongWithCache({
      item: stubSong('s3'),
      demo: false,
      cache,
      services,
      isCurrent: () => true,
      canApplyRevalidation: () => false,
      onCacheHit: vi.fn(),
      onSongLoaded: vi.fn(),
      onPersonalOverlay: vi.fn(),
      onRevalidated: onRevalidatedScrolled,
    });
    await first.settled;
    expect(cache.get('s3')?.song).toEqual(updated);
    expect(onRevalidatedScrolled).not.toHaveBeenCalled();

    // Case 2: user navigated away before revalidation finished.
    const furtherUpdated = fullSong('s3', { tonality: 'Em' });
    songMock.mockResolvedValue(furtherUpdated);
    let current = true;
    const onRevalidatedAway = vi.fn();
    const second = await openSongWithCache({
      item: stubSong('s3'),
      demo: false,
      cache,
      services,
      isCurrent: () => current,
      canApplyRevalidation: () => true,
      onCacheHit: vi.fn(),
      onSongLoaded: vi.fn(),
      onPersonalOverlay: vi.fn(),
      onRevalidated: onRevalidatedAway,
    });
    current = false;
    await second.settled;
    expect(cache.get('s3')?.song).toEqual(furtherUpdated);
    expect(onRevalidatedAway).not.toHaveBeenCalled();
  });

  it('does not let an in-flight revalidation overwrite a personal edit saved in the meantime', async () => {
    const cache = createSongCache();
    const original = fullSong('s4');
    const localEdit = fullSong('s4', {
      sections: [{ name: 'Verse', lines: [{ type: 'lyrics', text: 'Just saved' }] }],
    });
    cache.set({ song: original, personalLoaded: true });

    const songDeferred = deferred<Song>();
    const personalDeferred = deferred<Song | undefined>();
    const services: SongLoadServices = {
      song: vi.fn(() => songDeferred.promise),
      songFromSource: vi.fn(),
      personalSong: vi.fn(() => personalDeferred.promise),
    };
    const onRevalidated = vi.fn();

    const result = await openSongWithCache({
      item: stubSong('s4'),
      demo: false,
      cache,
      services,
      isCurrent: () => true,
      onCacheHit: vi.fn(),
      onSongLoaded: vi.fn(),
      onPersonalOverlay: vi.fn(),
      onRevalidated,
    });

    // User saves a personal edit while revalidation is still in flight.
    cache.setPersonal('s4', localEdit);

    songDeferred.resolve(original);
    personalDeferred.resolve(undefined);
    await result.settled;

    expect(cache.get('s4')?.personal).toEqual(localEdit);
    expect(onRevalidated).not.toHaveBeenCalled();
  });

  it('swallows background revalidation failures without disrupting the cached song', async () => {
    const cache = createSongCache();
    cache.set({ song: fullSong('s5'), personalLoaded: true });

    const services: SongLoadServices = {
      song: vi.fn().mockRejectedValue(new Error('offline')),
      songFromSource: vi.fn(),
      personalSong: vi.fn().mockRejectedValue(new Error('offline')),
    };
    const onRevalidated = vi.fn();

    const result = await openSongWithCache({
      item: stubSong('s5'),
      demo: false,
      cache,
      services,
      isCurrent: () => true,
      onCacheHit: vi.fn(),
      onSongLoaded: vi.fn(),
      onPersonalOverlay: vi.fn(),
      onRevalidated,
    });
    await expect(result.settled).resolves.toBeUndefined();
    expect(onRevalidated).not.toHaveBeenCalled();
  });
});

describe('openSongWithCache — cache miss and parallel personal lookup', () => {
  it('fires personalSong in parallel, renders song immediately when loaded, and applies personal overlay on arrival', async () => {
    const cache = createSongCache();
    const loaded = fullSong('p1');
    const personal = fullSong('p1', {
      sections: [{ name: 'Verse', lines: [{ type: 'lyrics', text: 'My version' }] }],
    });

    const songDeferred = deferred<Song>();
    const personalDeferred = deferred<Song | undefined>();
    const services: SongLoadServices = {
      song: vi.fn(() => songDeferred.promise),
      songFromSource: vi.fn(),
      personalSong: vi.fn(() => personalDeferred.promise),
    };

    const onCacheHit = vi.fn();
    const onCacheMiss = vi.fn();
    const onSongLoaded = vi.fn();
    const onPersonalOverlay = vi.fn();

    const openPromise = openSongWithCache({
      item: stubSong('p1', { search_source: 'catalog' }),
      demo: false,
      cache,
      services,
      isCurrent: () => true,
      onCacheHit,
      onCacheMiss,
      onSongLoaded,
      onPersonalOverlay,
      onRevalidated: vi.fn(),
    });

    // Both requests are in flight before either resolves.
    expect(onCacheMiss).toHaveBeenCalledTimes(1);
    expect(onCacheHit).not.toHaveBeenCalled();
    expect(services.song).toHaveBeenCalledWith('p1');
    expect(services.personalSong).toHaveBeenCalledWith('p1');

    // Song finishes first -> renders immediately without waiting for personalSong.
    songDeferred.resolve(loaded);
    const result = await openPromise;
    expect(result.hit).toBe(false);
    expect(onSongLoaded).toHaveBeenCalledTimes(1);
    expect(onSongLoaded).toHaveBeenCalledWith({
      song: loaded,
      originalSong: loaded,
      personal: undefined,
    });
    expect(onPersonalOverlay).not.toHaveBeenCalled();
    expect(cache.get('p1')?.song).toEqual(loaded);
    expect(cache.get('p1')?.personalLoaded).toBe(false);

    // Personal overlay arrives later -> applies overlay and updates cache.
    personalDeferred.resolve(personal);
    await result.settled;
    expect(onPersonalOverlay).toHaveBeenCalledTimes(1);
    expect(onPersonalOverlay).toHaveBeenCalledWith({
      song: personal,
      originalSong: loaded,
      personal,
    });
    expect(cache.get('p1')?.personal).toEqual(personal);
    expect(cache.get('p1')?.personalLoaded).toBe(true);
  });

  it('renders personal overlay directly in one commit when personalSong resolves before song load', async () => {
    const cache = createSongCache();
    const loaded = fullSong('p2');
    const personal = fullSong('p2', { title: 'My Custom Title' });

    const songDeferred = deferred<Song>();
    const personalDeferred = deferred<Song | undefined>();
    const services: SongLoadServices = {
      song: vi.fn(() => songDeferred.promise),
      songFromSource: vi.fn(),
      personalSong: vi.fn(() => personalDeferred.promise),
    };

    const onSongLoaded = vi.fn();
    const onPersonalOverlay = vi.fn();

    const openPromise = openSongWithCache({
      item: stubSong('p2'),
      demo: false,
      cache,
      services,
      isCurrent: () => true,
      onCacheHit: vi.fn(),
      onSongLoaded,
      onPersonalOverlay,
      onRevalidated: vi.fn(),
    });

    personalDeferred.resolve(personal);
    await Promise.resolve();
    songDeferred.resolve(loaded);

    const result = await openPromise;
    await result.settled;

    expect(onSongLoaded).toHaveBeenCalledTimes(1);
    expect(onSongLoaded).toHaveBeenCalledWith({
      song: personal,
      originalSong: loaded,
      personal,
    });
    expect(onPersonalOverlay).not.toHaveBeenCalled();
    expect(cache.get('p2')?.personal).toEqual(personal);
    expect(cache.get('p2')?.personalLoaded).toBe(true);
  });

  it('defers personalSong for numeric provider search stubs until canonical id is returned', async () => {
    const cache = createSongCache();
    const sourceUrl = 'https://www.tab4u.com/tabs/songs/241_song.html';
    const providerStub = stubSong('241', { source_url: sourceUrl, search_source: 'tab4u' });
    const loaded = fullSong('canonical-241', { source_url: sourceUrl, search_source: 'tab4u' });
    const personal = fullSong('canonical-241', { source_url: sourceUrl, title: 'Personal Tab4U' });

    expect(canPrefetchPersonalSong(providerStub)).toBe(false);
    expect(canPrefetchPersonalSong(stubSong('canonical-241', { source_url: sourceUrl, search_source: 'tab4u' }))).toBe(true);

    const songDeferred = deferred<Song>();
    const services: SongLoadServices = {
      song: vi.fn(),
      songFromSource: vi.fn(() => songDeferred.promise),
      personalSong: vi.fn().mockResolvedValue(personal),
    };

    const onSongLoaded = vi.fn();
    const onPersonalOverlay = vi.fn();

    const openPromise = openSongWithCache({
      item: providerStub,
      demo: false,
      cache,
      services,
      isCurrent: () => true,
      onCacheHit: vi.fn(),
      onSongLoaded,
      onPersonalOverlay,
      onRevalidated: vi.fn(),
    });

    expect(services.personalSong).not.toHaveBeenCalled();

    songDeferred.resolve(loaded);
    const result = await openPromise;
    await result.settled;

    expect(services.personalSong).toHaveBeenCalledTimes(1);
    expect(services.personalSong).toHaveBeenCalledWith('canonical-241');
    expect(onSongLoaded).toHaveBeenCalledWith({ song: loaded, originalSong: loaded, personal: undefined });
    expect(onPersonalOverlay).toHaveBeenCalledWith({ song: personal, originalSong: loaded, personal });
    expect(cache.get(providerStub)?.personal).toEqual(personal);
  });

  it('propagates song load errors and reports personalSong errors without corrupting cache', async () => {
    const cache = createSongCache();
    const failServices: SongLoadServices = {
      song: vi.fn().mockRejectedValue(new Error('CACHE_MISS')),
      songFromSource: vi.fn(),
      personalSong: vi.fn().mockRejectedValue(new Error('ignored secondary error')),
    };

    await expect(
      openSongWithCache({
        item: stubSong('err-1'),
        demo: false,
        cache,
        services: failServices,
        isCurrent: () => true,
        onCacheHit: vi.fn(),
        onSongLoaded: vi.fn(),
        onPersonalOverlay: vi.fn(),
        onRevalidated: vi.fn(),
      }),
    ).rejects.toThrow('CACHE_MISS');
    expect(cache.get('err-1')).toBeUndefined();

    // Personal error after song succeeds reports via onPersonalError and leaves personalLoaded false.
    const loaded = fullSong('err-2');
    const onSongLoaded = vi.fn();
    const onPersonalError = vi.fn();
    const partialServices: SongLoadServices = {
      song: vi.fn().mockResolvedValue(loaded),
      songFromSource: vi.fn(),
      personalSong: vi.fn().mockRejectedValue(new Error('Your session expired. Please sign in again.')),
    };

    const result = await openSongWithCache({
      item: stubSong('err-2'),
      demo: false,
      cache,
      services: partialServices,
      isCurrent: () => true,
      onCacheHit: vi.fn(),
      onSongLoaded,
      onPersonalOverlay: vi.fn(),
      onRevalidated: vi.fn(),
      onPersonalError,
    });
    await result.settled;

    expect(onSongLoaded).toHaveBeenCalledWith({ song: loaded, originalSong: loaded, personal: undefined });
    expect(onPersonalError).toHaveBeenCalledTimes(1);
    expect(cache.get('err-2')?.personalLoaded).toBe(false);
  });
});
