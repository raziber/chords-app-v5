import type { Song } from './types';

export type SongQueue = { songs: Song[]; currentIndex: number; source: string; history: Song[]; fallbackSongs: Song[] };
const STORAGE_KEY = 'chords.songQueue';
export const emptyQueue = (): SongQueue => ({ songs: [], currentIndex: -1, source: '', history: [], fallbackSongs: [] });
export const clearQueue = (queue: SongQueue): SongQueue => queue.currentIndex >= 0 && queue.songs[queue.currentIndex]
  ? { ...queue, songs: [queue.songs[queue.currentIndex]], currentIndex: 0, source: 'Your queue', fallbackSongs: [] }
  : { songs: [], currentIndex: -1, source: '', history: queue.history, fallbackSongs: [] };
const sameSong = (left: Song, right: Song) => left.id === right.id && left.source_url === right.source_url;

export function addSongToQueue(queue: SongQueue, song: Song): SongQueue {
  if (queue.songs.some(item => sameSong(item, song))) return queue;
  if (queue.currentIndex < 0) return { ...queue, songs: [...queue.songs, song], source: 'Your queue' };
  return { ...queue, songs: [...queue.songs, song], source: 'Your queue' };
}

/** Inserts a song from queue history into Up Next at `targetIndex`, or appends it to the end. */
export function insertHistorySongIntoQueue(
  queue: SongQueue,
  historyIndex: number,
  targetIndex?: number,
): SongQueue {
  if (historyIndex < 0 || historyIndex >= queue.history.length) return queue;
  const song = queue.history[historyIndex];
  const minIndex = queue.currentIndex >= 0 ? queue.currentIndex + 1 : 0;
  const existing = queue.songs.findIndex(item => sameSong(item, song));
  if (existing >= 0) {
    if (targetIndex === undefined || existing === queue.currentIndex) return queue;
    const clamped = Math.max(minIndex, Math.min(queue.songs.length - 1, targetIndex));
    return reorderQueuedSong(queue, existing, clamped);
  }
  const insertAt = targetIndex === undefined
    ? queue.songs.length
    : Math.max(minIndex, Math.min(queue.songs.length, targetIndex));
  const songs = [...queue.songs];
  songs.splice(insertAt, 0, song);
  return { ...queue, songs, source: 'Your queue' };
}

export const queueHasUpcoming = (queue: SongQueue): boolean => queue.currentIndex >= 0 && queue.currentIndex < queue.songs.length - 1;
export const queueHasNext = (queue: SongQueue): boolean => queueHasUpcoming(queue) || queue.fallbackSongs.length > 0;
export const queueNeedsFallback = (queue: SongQueue): boolean => queue.songs.length === 0 || (queue.currentIndex >= 0 && !queueHasNext(queue));

/** Starts a queue at the selected song while preserving the source collection order. */
export function queueFromSource(songs: Song[], selected: Song, source: string): SongQueue {
  const currentIndex = songs.findIndex(song => sameSong(song, selected));
  return { songs: [selected], currentIndex: 0, source, history: [], fallbackSongs: currentIndex >= 0 ? songs.slice(currentIndex + 1) : songs };
}

/** Makes a queued song current and consumes every entry that preceded it. */
export function activateQueuedSong(queue: SongQueue, index: number): SongQueue {
  if (index === queue.songs.length && queue.fallbackSongs.length > 0) {
    const current = queue.currentIndex >= 0 ? queue.songs[queue.currentIndex] : undefined;
    const history = current ? [...queue.history.filter(song => !sameSong(song, current)), current].slice(-20) : queue.history;
    return { ...queue, songs: [queue.fallbackSongs[0]], currentIndex: 0, history, fallbackSongs: queue.fallbackSongs.slice(1) };
  }
  if (index < 0 || index >= queue.songs.length) return queue;
  const selected = queue.songs[index];
  const current = queue.currentIndex >= 0 ? queue.songs[queue.currentIndex] : undefined;
  const history = current && !sameSong(current, selected) ? [...queue.history.filter(song => !sameSong(song, current)), current].slice(-20) : queue.history;
  return { ...queue, songs: queue.songs.slice(index), currentIndex: 0, history };
}

/** Restores a previously played queue entry and keeps the current song available as Next. */
export function restoreQueuedSong(queue: SongQueue, historyIndex: number): SongQueue {
  if (historyIndex < 0 || historyIndex >= queue.history.length) return queue;
  const selected = queue.history[historyIndex];
  const currentAndUpcoming = queue.currentIndex >= 0 ? queue.songs.slice(queue.currentIndex) : queue.songs;
  return {
    ...queue,
    songs: [selected, ...currentAndUpcoming.filter(song => !sameSong(song, selected))],
    currentIndex: 0,
    history: queue.history.filter((_, index) => index !== historyIndex),
  };
}

/** Ensures an independently opened reader song is current while preserving queued upcoming songs. */
export function queueWithCurrentSong(queue: SongQueue, song: Song): SongQueue {
  const existing = queue.songs.findIndex(item => sameSong(item, song));
  if (existing >= 0) return activateQueuedSong(queue, existing);
  const current = queue.currentIndex >= 0 ? queue.songs[queue.currentIndex] : undefined;
  const history = current ? [...queue.history.filter(item => !sameSong(item, current)), current].slice(-20) : queue.history;
  const upcoming = queue.currentIndex >= 0 ? queue.songs.slice(queue.currentIndex + 1) : queue.songs;
  return { ...queue, songs: [song, ...upcoming], currentIndex: 0, history };
}

/** Moves within the queue and records songs left behind as session history. */
export function moveQueue(queue: SongQueue, index: number): SongQueue {
  if (index < 0 || index >= queue.songs.length || index === queue.currentIndex) return queue;
  const current = queue.songs[queue.currentIndex];
  const history = current ? [...queue.history.filter(song => !sameSong(song, current)), current].slice(-20) : queue.history;
  return { ...queue, currentIndex: index, history };
}

export function removeQueuedSong(queue: SongQueue, index: number): SongQueue {
  if (index < 0 || index >= queue.songs.length) return queue;
  const songs = queue.songs.filter((_, songIndex) => songIndex !== index);
  if (!songs.length) return queue.fallbackSongs.length > 0
    ? { ...queue, songs: [queue.fallbackSongs[0]], currentIndex: 0, fallbackSongs: queue.fallbackSongs.slice(1) }
    : { ...queue, songs: [], currentIndex: -1 };
  const currentIndex = index < queue.currentIndex ? queue.currentIndex - 1 : index === queue.currentIndex ? Math.min(index, songs.length - 1) : queue.currentIndex;
  return { ...queue, songs, currentIndex };
}

/** Removes all occurrences of a deleted song from active queue, history, and fallback list. */
export function removeSongFromQueue(queue: SongQueue, songId: string): SongQueue {
  const history = queue.history.filter(item => item.id !== songId);
  const fallbackSongs = queue.fallbackSongs.filter(item => item.id !== songId);
  let next: SongQueue = { ...queue, history, fallbackSongs };
  for (let index = next.songs.length - 1; index >= 0; index -= 1) {
    if (next.songs[index].id === songId) next = removeQueuedSong(next, index);
  }
  return next;
}

export function reorderQueuedSong(queue: SongQueue, from: number, to: number): SongQueue {
  if (from < 0 || to < 0 || from >= queue.songs.length || to >= queue.songs.length || from === to) return queue;
  const songs = [...queue.songs], [moved] = songs.splice(from, 1); songs.splice(to, 0, moved);
  let currentIndex = queue.currentIndex;
  if (from === currentIndex) currentIndex = to;
  else if (from < currentIndex && to >= currentIndex) currentIndex--;
  else if (from > currentIndex && to <= currentIndex) currentIndex++;
  return { ...queue, songs, currentIndex };
}

export function loadQueue(): SongQueue {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as SongQueue | null;
    return value && Array.isArray(value.songs) && Array.isArray(value.history) && Number.isInteger(value.currentIndex)
      ? { ...value, fallbackSongs: Array.isArray(value.fallbackSongs) ? value.fallbackSongs : [] }
      : emptyQueue();
  } catch { return emptyQueue(); }
}

export const saveQueue = (queue: SongQueue): void => localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
