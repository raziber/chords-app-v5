/**
 * Bounded in-memory LRU cache for loaded songs and personal overlays, plus
 * stale-while-revalidate and parallel-personal loading orchestration.
 *
 * Kept strictly in memory (never in service-worker or persistent storage) so
 * authenticated song content and personal overlays are cleared on sign-out or
 * reload.
 */
import { loadSongForReader, usesLoadedSong } from './navigation';
import { normalizedSourceUrl } from './songIdentity';
import type { Song } from './types';

export const DEFAULT_SONG_CACHE_MAX_ENTRIES = 50;

export type CachedSongEntry = {
  /** Canonical loaded song from the catalog or provider. */
  song: Song;
  /** User's personal overlay for this song, if one exists. */
  personal?: Song;
  /** Whether a personal overlay lookup has completed for this song. */
  personalLoaded: boolean;
  /** Epoch milliseconds when the entry was last stored or refreshed. */
  updatedAt: number;
};

export type SongCacheLookup = string | Pick<Song, 'id' | 'source_url'>;

export type SongCacheSetInput = {
  song: Song;
  personal?: Song;
  personalLoaded?: boolean;
  stub?: Pick<Song, 'id' | 'source_url'>;
  aliases?: string[];
};

export type SongCache = {
  get: (lookup: SongCacheLookup) => CachedSongEntry | undefined;
  set: (input: SongCacheSetInput) => CachedSongEntry;
  setPersonal: (lookup: SongCacheLookup, personal: Song | undefined, fallbackOriginal?: Song) => CachedSongEntry | undefined;
  invalidate: (lookup: SongCacheLookup) => boolean;
  clear: () => void;
  size: () => number;
  clearGeneration: () => number;
  mutationToken: (lookup: SongCacheLookup) => string;
};

type InternalEntry = CachedSongEntry & {
  canonicalKey: string;
  aliases: Set<string>;
  mutationVersion: number;
};

function idKey(id?: string): string | undefined {
  const trimmed = id?.trim();
  return trimmed ? `id:${trimmed}` : undefined;
}

function sourceUrlKey(url?: string): string | undefined {
  if (!url) return undefined;
  const normalized = normalizedSourceUrl(url);
  if (normalized) return `url:${normalized}`;
  const trimmed = url.trim();
  return trimmed ? `url:${trimmed}` : undefined;
}

function aliasKey(value: string): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) return undefined;
  return /^https?:\/\//i.test(trimmed) ? sourceUrlKey(trimmed) : idKey(trimmed);
}

/** Stable React key for a song reader session so personal overlays do not remount SongPage. */
export function songReaderKey(song: Pick<Song, 'id' | 'source_url'>): string {
  return song.source_url || song.id;
}

/**
 * Returns true when a stub carries an id likely to match the canonical song id,
 * allowing personal-overlay lookup to run concurrently with song loading.
 */
export function canPrefetchPersonalSong(item: Song): boolean {
  const trimmed = item.id?.trim();
  if (!trimmed) return false;
  if (
    (item.search_source === 'tab4u' || item.search_source === 'ultimate-guitar') &&
    /^\d+$/.test(trimmed)
  ) {
    return false;
  }
  return true;
}

/** Builds a compact stub from a loaded song for local history and queue storage. */
export function songStubFromLoaded(loaded: Song, fallback?: Song): Song {
  const stub: Song = {
    id: loaded.id,
    title: loaded.title || fallback?.title || '',
    artist: loaded.artist || fallback?.artist || '',
  };
  const sourceUrl = loaded.source_url ?? fallback?.source_url;
  if (sourceUrl) stub.source_url = sourceUrl;
  const tonality = loaded.tonality ?? fallback?.tonality;
  if (tonality !== undefined) stub.tonality = tonality;
  const capo = loaded.capo ?? fallback?.capo;
  if (capo !== undefined) stub.capo = capo;
  if (loaded.tuning !== undefined) stub.tuning = loaded.tuning;
  if (loaded.bpm !== undefined) stub.bpm = loaded.bpm;
  const type = loaded.type ?? fallback?.type;
  if (type !== undefined) stub.type = type;
  const votes = loaded.votes ?? fallback?.votes;
  if (votes !== undefined) stub.votes = votes;
  const album = loaded.album ?? fallback?.album;
  if (album !== undefined) stub.album = album;
  const albumCoverUrl = loaded.album_cover_url ?? fallback?.album_cover_url;
  if (albumCoverUrl !== undefined) stub.album_cover_url = albumCoverUrl;
  const searchSource = loaded.search_source ?? fallback?.search_source;
  if (searchSource !== undefined) stub.search_source = searchSource;
  const attributions = loaded.source_attributions?.length
    ? loaded.source_attributions
    : fallback?.source_attributions;
  if (attributions?.length) stub.source_attributions = attributions;
  const userOwned = loaded.user_owned ?? fallback?.user_owned;
  if (userOwned !== undefined) stub.user_owned = userOwned;
  const status = loaded.status ?? fallback?.status;
  if (status !== undefined) stub.status = status;
  return stub;
}

function stableSerialize(value: unknown): string {
  if (value === null || typeof value !== 'object') return JSON.stringify(value);
  if (Array.isArray(value)) {
    return `[${value.map(item => (item === undefined ? 'null' : stableSerialize(item))).join(',')}]`;
  }
  const record = value as Record<string, unknown>;
  const keys = Object.keys(record).filter(key => record[key] !== undefined).sort();
  return `{${keys.map(key => `${JSON.stringify(key)}:${stableSerialize(record[key])}`).join(',')}}`;
}

/** Compares two songs structurally so unchanged revalidation responses avoid re-rendering. */
export function songsContentEqual(left?: Song, right?: Song): boolean {
  if (left === right) return true;
  if (!left || !right) return false;
  return stableSerialize(left) === stableSerialize(right);
}

/**
 * Creates a bounded LRU song cache keyed by canonical song id and indexed by
 * normalized source URL and explicit aliases.
 */
export function createSongCache(maxEntries = DEFAULT_SONG_CACHE_MAX_ENTRIES): SongCache {
  const cap = Math.max(1, Math.floor(maxEntries));
  const entries = new Map<string, InternalEntry>();
  const aliasIndex = new Map<string, string>();
  let clearCount = 0;
  let mutationCounter = 0;

  const toPublic = (entry: InternalEntry): CachedSongEntry => ({
    song: entry.song,
    personal: entry.personal,
    personalLoaded: entry.personalLoaded,
    updatedAt: entry.updatedAt,
  });

  const detachEntry = (canonicalKey: string): boolean => {
    const existing = entries.get(canonicalKey);
    if (!existing) return false;
    entries.delete(canonicalKey);
    for (const alias of existing.aliases) {
      if (aliasIndex.get(alias) === canonicalKey) aliasIndex.delete(alias);
    }
    return true;
  };

  const peekCanonicalKey = (lookup: SongCacheLookup): string | undefined => {
    if (typeof lookup === 'string') {
      const byId = idKey(lookup);
      if (byId && entries.has(byId)) return byId;
      if (byId) {
        const mapped = aliasIndex.get(byId);
        if (mapped && entries.has(mapped)) return mapped;
      }
      const byUrl = sourceUrlKey(lookup);
      if (byUrl) {
        const mapped = aliasIndex.get(byUrl);
        if (mapped && entries.has(mapped)) return mapped;
      }
      return undefined;
    }

    const urlKey = sourceUrlKey(lookup.source_url);
    if (urlKey) {
      const mapped = aliasIndex.get(urlKey);
      if (mapped && entries.has(mapped)) return mapped;
    }

    const primaryId = idKey(lookup.id);
    if (!primaryId) return undefined;
    const candidate = entries.has(primaryId) ? primaryId : aliasIndex.get(primaryId);
    if (!candidate) return undefined;
    const entry = entries.get(candidate);
    if (!entry) return undefined;

    // Provider stubs from different sources can share a numeric id; require URL compatibility when both carry a URL.
    const entryUrlKey = sourceUrlKey(entry.song.source_url);
    if (urlKey && entryUrlKey && urlKey !== entryUrlKey) return undefined;
    return candidate;
  };

  const touch = (canonicalKey: string, entry: InternalEntry) => {
    entries.delete(canonicalKey);
    entries.set(canonicalKey, entry);
  };

  const evictOverflow = () => {
    while (entries.size > cap) {
      const oldestKey = entries.keys().next().value;
      if (!oldestKey) break;
      detachEntry(oldestKey);
    }
  };

  const registerAliases = (canonicalKey: string, target: Set<string>, keys: Iterable<string>) => {
    for (const key of keys) {
      if (key === canonicalKey) continue;
      if (key.startsWith('id:') && entries.has(key)) continue;
      const previousOwner = aliasIndex.get(key);
      if (previousOwner && previousOwner !== canonicalKey) {
        entries.get(previousOwner)?.aliases.delete(key);
      }
      aliasIndex.set(key, canonicalKey);
      target.add(key);
    }
  };

  const set = (input: SongCacheSetInput): CachedSongEntry => {
    const canonicalKey = idKey(input.song.id) ?? sourceUrlKey(input.song.source_url);
    const now = Date.now();
    if (!canonicalKey) {
      return {
        song: input.song,
        personal: input.personal,
        personalLoaded: input.personalLoaded ?? false,
        updatedAt: now,
      };
    }

    const existing = entries.get(canonicalKey);
    const aliases = new Set<string>(existing?.aliases ?? []);
    const incomingAliases: string[] = [];

    const songUrl = sourceUrlKey(input.song.source_url);
    if (songUrl) incomingAliases.push(songUrl);
    const stubUrl = sourceUrlKey(input.stub?.source_url);
    if (stubUrl) incomingAliases.push(stubUrl);
    if (input.stub && !input.stub.source_url && input.stub.id && input.stub.id !== input.song.id) {
      const stubId = idKey(input.stub.id);
      if (stubId) incomingAliases.push(stubId);
    }
    for (const rawAlias of input.aliases ?? []) {
      const key = aliasKey(rawAlias);
      if (key) incomingAliases.push(key);
    }

    const personalLoaded = input.personalLoaded ?? existing?.personalLoaded ?? false;
    const personal =
      input.personalLoaded !== undefined
        ? input.personal
        : input.personal !== undefined
          ? input.personal
          : existing?.personal;

    const entry: InternalEntry = {
      canonicalKey,
      song: input.song,
      personal,
      personalLoaded,
      updatedAt: now,
      aliases,
      mutationVersion: existing?.mutationVersion ?? 0,
    };

    touch(canonicalKey, entry);
    registerAliases(canonicalKey, entry.aliases, incomingAliases);
    evictOverflow();
    return toPublic(entry);
  };

  return {
    get(lookup) {
      const canonicalKey = peekCanonicalKey(lookup);
      if (!canonicalKey) return undefined;
      const entry = entries.get(canonicalKey);
      if (!entry) return undefined;
      touch(canonicalKey, entry);
      return toPublic(entry);
    },

    set,

    setPersonal(lookup, personal, fallbackOriginal) {
      const canonicalKey = peekCanonicalKey(lookup);
      const existing = canonicalKey ? entries.get(canonicalKey) : undefined;
      if (existing && canonicalKey) {
        const updated: InternalEntry = {
          ...existing,
          personal,
          personalLoaded: true,
          updatedAt: Date.now(),
          mutationVersion: ++mutationCounter,
        };
        touch(canonicalKey, updated);
        return toPublic(updated);
      }
      if (!fallbackOriginal) return undefined;
      const created = set({ song: fallbackOriginal, personal, personalLoaded: true });
      const createdKey = peekCanonicalKey(fallbackOriginal);
      if (createdKey) {
        const entry = entries.get(createdKey);
        if (entry) entry.mutationVersion = ++mutationCounter;
      }
      return created;
    },

    invalidate(lookup) {
      const canonicalKey = peekCanonicalKey(lookup);
      if (!canonicalKey) return false;
      mutationCounter += 1;
      return detachEntry(canonicalKey);
    },

    clear() {
      clearCount += 1;
      mutationCounter += 1;
      entries.clear();
      aliasIndex.clear();
    },

    size: () => entries.size,

    clearGeneration: () => clearCount,

    mutationToken(lookup) {
      const canonicalKey = peekCanonicalKey(lookup);
      const entry = canonicalKey ? entries.get(canonicalKey) : undefined;
      return `${clearCount}:${entry ? entry.mutationVersion : -1}`;
    },
  };
}

export const songCache = createSongCache();

export type SongLoadServices = {
  song: (id: string) => Promise<Song>;
  songFromSource: (url: string, votes?: number) => Promise<Song>;
  personalSong: (id: string) => Promise<Song | undefined>;
};

export type SongOpenPayload = {
  song: Song;
  originalSong: Song;
  personal?: Song;
};

export type OpenSongWithCacheOptions = {
  item: Song;
  demo: boolean;
  cache: SongCache;
  services: SongLoadServices;
  /** Returns true while this open request is still the active reader view. */
  isCurrent: () => boolean;
  /**
   * Returns true when applying a background revalidation update to the live
   * view will not disrupt the user (for example, scroll is at top and no
   * dialog is open). Defaults to true.
   */
  canApplyRevalidation?: () => boolean;
  /** Invoked synchronously on a cache hit so the reader renders immediately. */
  onCacheHit: (payload: SongOpenPayload) => void;
  /** Invoked synchronously on a cache miss before network requests start. */
  onCacheMiss?: () => void;
  /** Invoked on a cache miss as soon as the song sheet has loaded. */
  onSongLoaded: (payload: SongOpenPayload) => void;
  /** Invoked if a personal overlay arrives after the song was already rendered. */
  onPersonalOverlay: (payload: SongOpenPayload) => void;
  /** Invoked when background revalidation finds changed content and can safely apply it. */
  onRevalidated: (payload: SongOpenPayload) => void;
  /** Invoked if fetching the personal overlay fails on a cache miss. */
  onPersonalError?: (error: unknown) => void;
};

export type OpenSongWithCacheResult = {
  hit: boolean;
  /** Resolves once background revalidation (hit) or parallel personal lookup (miss) settles. */
  settled: Promise<void>;
};

type SettledOutcome<T> =
  | { settled: false }
  | { settled: true; ok: true; value: T }
  | { settled: true; ok: false; error: unknown };

function trackPromise<T>(promise: Promise<T>): {
  state: () => SettledOutcome<T>;
  done: Promise<{ ok: true; value: T } | { ok: false; error: unknown }>;
} {
  let outcome: SettledOutcome<T> = { settled: false };
  const done = promise.then(
    value => {
      outcome = { settled: true, ok: true, value };
      return { ok: true as const, value };
    },
    error => {
      outcome = { settled: true, ok: false, error };
      return { ok: false as const, error };
    },
  );
  return { state: () => outcome, done };
}

/**
 * Opens a song using the in-memory cache:
 * - On cache hit: renders synchronously without a loading state, then
 *   revalidates in the background and updates the live view only if the user
 *   is still on the same song, content changed, and applying will not disrupt.
 * - On cache miss: fires personal-overlay lookup in parallel when the stub id
 *   is canonical, renders the song as soon as loaded, and applies the personal
 *   overlay when it arrives.
 */
export async function openSongWithCache({
  item,
  demo,
  cache,
  services,
  isCurrent,
  canApplyRevalidation,
  onCacheHit,
  onCacheMiss,
  onSongLoaded,
  onPersonalOverlay,
  onRevalidated,
  onPersonalError,
}: OpenSongWithCacheOptions): Promise<OpenSongWithCacheResult> {
  const cached = cache.get(item);
  if (cached && usesLoadedSong(cached.song, demo)) {
    const cachedSong = cached.song;
    const cachedPersonal = cached.personal;
    const shown = cachedPersonal ?? cachedSong;
    onCacheHit({ song: shown, originalSong: cachedSong, personal: cachedPersonal });

    if (demo && cached.personalLoaded) {
      return { hit: true, settled: Promise.resolve() };
    }

    const startToken = cache.mutationToken(cachedSong.id);
    const revalidateStub: Song = {
      ...item,
      id: cachedSong.id,
      source_url: cachedSong.source_url ?? item.source_url,
      sections: undefined,
      raw_content: undefined,
    };

    const settled = (async () => {
      try {
        const [freshSong, initialPersonal] = await Promise.all([
          demo ? Promise.resolve(cachedSong) : loadSongForReader(revalidateStub, false, services),
          services.personalSong(cachedSong.id),
        ]);
        const freshPersonal =
          freshSong.id === cachedSong.id ? initialPersonal : await services.personalSong(freshSong.id);

        if (cache.mutationToken(cachedSong.id) !== startToken) return;
        if (!usesLoadedSong(freshSong, demo)) return;

        cache.set({ song: freshSong, personal: freshPersonal, personalLoaded: true, stub: item });
        if (!isCurrent()) return;

        const changed =
          !songsContentEqual(cachedSong, freshSong) ||
          !songsContentEqual(cachedPersonal, freshPersonal);
        if (!changed) return;

        if (songReaderKey(freshSong) !== songReaderKey(cachedSong)) return;
        if (canApplyRevalidation && !canApplyRevalidation()) return;

        onRevalidated({
          song: freshPersonal ?? freshSong,
          originalSong: freshSong,
          personal: freshPersonal,
        });
      } catch {
        /* Background revalidation errors never disrupt an already rendered cached song. */
      }
    })();

    return { hit: true, settled };
  }

  onCacheMiss?.();
  const startGeneration = cache.clearGeneration();
  const songPromise = loadSongForReader(item, demo, services);
  const prefetchedId = canPrefetchPersonalSong(item) ? item.id : undefined;
  const prefetchedPersonal = prefetchedId ? trackPromise(services.personalSong(prefetchedId)) : undefined;

  const loaded = await songPromise;
  const canCacheLoaded = cache.clearGeneration() === startGeneration && usesLoadedSong(loaded, demo);

  if (!isCurrent()) {
    if (canCacheLoaded) {
      const outcome = prefetchedId === loaded.id ? prefetchedPersonal?.state() : undefined;
      if (outcome?.settled && outcome.ok) {
        cache.set({ song: loaded, personal: outcome.value, personalLoaded: true, stub: item });
      } else {
        cache.set({ song: loaded, personal: undefined, personalLoaded: false, stub: item });
      }
    }
    return { hit: false, settled: Promise.resolve() };
  }

  const prefetchedMatches = prefetchedId === loaded.id && prefetchedPersonal !== undefined;
  const prefetchedState = prefetchedMatches ? prefetchedPersonal.state() : undefined;

  if (prefetchedState?.settled) {
    if (prefetchedState.ok) {
      const personal = prefetchedState.value;
      if (canCacheLoaded) {
        cache.set({ song: loaded, personal, personalLoaded: true, stub: item });
      }
      onSongLoaded({ song: personal ?? loaded, originalSong: loaded, personal });
      return { hit: false, settled: Promise.resolve() };
    }

    if (canCacheLoaded) {
      cache.set({ song: loaded, personal: undefined, personalLoaded: false, stub: item });
    }
    onSongLoaded({ song: loaded, originalSong: loaded, personal: undefined });
    onPersonalError?.(prefetchedState.error);
    return { hit: false, settled: Promise.resolve() };
  }

  if (canCacheLoaded) {
    cache.set({ song: loaded, personal: undefined, personalLoaded: false, stub: item });
  }
  const postLoadToken = cache.mutationToken(loaded.id);
  onSongLoaded({ song: loaded, originalSong: loaded, personal: undefined });

  const activePersonal = prefetchedMatches
    ? prefetchedPersonal.done
    : trackPromise(services.personalSong(loaded.id)).done;

  const settled = activePersonal.then(result => {
    if (!result.ok) {
      if (isCurrent()) onPersonalError?.(result.error);
      return;
    }
    const personal = result.value;
    const unchangedSinceLoad =
      cache.clearGeneration() === startGeneration &&
      cache.mutationToken(loaded.id) === postLoadToken;
    if (unchangedSinceLoad && usesLoadedSong(loaded, demo)) {
      cache.set({ song: loaded, personal, personalLoaded: true, stub: item });
    }
    if (!isCurrent() || !personal || !unchangedSinceLoad) return;
    onPersonalOverlay({ song: personal, originalSong: loaded, personal });
  });

  return { hit: false, settled };
}
