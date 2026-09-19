import type { Song } from './types';

const STORAGE_KEY = 'chords.songHistory';
const MAX_HISTORY_LENGTH = 50;

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

const defaultStorage = () => typeof localStorage === 'undefined' ? undefined : localStorage;
const sameSong = (left: Song, right: Song) => left.id === right.id && left.source_url === right.source_url;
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

/** Records a successful song open once and moves repeat visits to the front. */
export function recordSong(history: Song[], song: Song): Song[] {
  return [song, ...history.filter(item => !sameSong(item, song))].slice(0, MAX_HISTORY_LENGTH);
}

export function saveSongHistory(history: Song[], storage: WritableStorage | undefined = defaultStorage()): void {
  storage?.setItem(STORAGE_KEY, JSON.stringify(history));
}
