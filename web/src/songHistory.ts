import type { Song } from './types';

const STORAGE_KEY = 'chords.songHistory';
const MAX_HISTORY_LENGTH = 50;

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

const defaultStorage = () => typeof localStorage === 'undefined' ? undefined : localStorage;
const isSong = (value: unknown): value is Song => {
  if (!value || typeof value !== 'object') return false;
  const candidate = value as Partial<Song>;
  return typeof candidate.id === 'string' && typeof candidate.title === 'string' && typeof candidate.artist === 'string';
};

/** Loads the most recently opened songs, newest first, from browser-local storage. */
export function loadSongHistory(storage: ReadableStorage | undefined = defaultStorage()): Song[] {
  if (!storage) return [];
  try {
    const value = JSON.parse(storage.getItem(STORAGE_KEY) || '[]') as unknown;
    return Array.isArray(value) ? value.filter(isSong).slice(0, MAX_HISTORY_LENGTH) : [];
  } catch {
    return [];
  }
}

/** Records each successful song open as a separate, newest-first play event. */
export function recordSong(history: Song[], song: Song): Song[] {
  return [song, ...history].slice(0, MAX_HISTORY_LENGTH);
}

/** Removes all entries for a deleted song from local playback history. */
export function removeSongFromHistory(history: Song[], songId: string): Song[] {
  return history.filter(item => item.id !== songId);
}

export function saveSongHistory(history: Song[], storage: WritableStorage | undefined = defaultStorage()): void {
  storage?.setItem(STORAGE_KEY, JSON.stringify(history));
}
