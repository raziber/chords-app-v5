import type { Song } from './types';

const STORAGE_KEY = 'chords.homeSuggestions';

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

export type CachedHomeSuggestions = { seedKey: string; songs: Song[] };

const defaultStorage = () => (typeof localStorage === 'undefined' ? undefined : localStorage);
const isSong = (value: unknown): value is Song => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<Song>;
  return typeof candidate.id === 'string' && typeof candidate.title === 'string' && typeof candidate.artist === 'string';
};

/**
 * Last blended Home Suggested list, shown instantly on the next visit while
 * library and recommendation-pool fetches refresh it in the background.
 * Keyed by the suggestion seeds so a changed listening history recomputes.
 */
export function loadCachedHomeSuggestions(storage: ReadableStorage | undefined = defaultStorage()): CachedHomeSuggestions | undefined {
  if (!storage) return undefined;
  try {
    const value = JSON.parse(storage.getItem(STORAGE_KEY) || 'null') as unknown;
    if (!value || typeof value !== 'object') return undefined;
    const candidate = value as Partial<CachedHomeSuggestions>;
    if (typeof candidate.seedKey !== 'string' || !Array.isArray(candidate.songs)) return undefined;
    const songs = candidate.songs.filter(isSong);
    return songs.length ? { seedKey: candidate.seedKey, songs } : undefined;
  } catch {
    return undefined;
  }
}

export function saveCachedHomeSuggestions(seedKey: string, songs: Song[], storage: WritableStorage | undefined = defaultStorage()): void {
  if (!storage || !songs.length) return;
  try {
    storage.setItem(STORAGE_KEY, JSON.stringify({ seedKey, songs }));
  } catch {
    // Cache is best-effort; a full or blocked storage must not break Home.
  }
}

export type HomeSuggestionSnapshot = { visit: number; songs: Song[] };

/**
 * Publish one list per home visit. A matching cache is instant; a cold visit
 * waits until its inputs settle. Background updates may refresh storage for a
 * future visit, but cannot replace visible rows.
 */
export function selectHomeSuggestionSnapshot(
  previous: HomeSuggestionSnapshot | undefined,
  visit: number,
  cached: CachedHomeSuggestions | undefined,
  seedKey: string,
  live: Song[],
  ready: boolean,
): HomeSuggestionSnapshot | undefined {
  if (previous?.visit === visit) return previous;
  const songs = cached?.seedKey === seedKey ? cached.songs : ready ? live : [];
  return songs.length ? { visit, songs } : undefined;
}
