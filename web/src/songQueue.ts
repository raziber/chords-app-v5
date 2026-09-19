import type { Song } from './types';

export type SongQueue = { songs: Song[]; currentIndex: number; source: string; history: Song[] };
const STORAGE_KEY = 'chords.songQueue';
export const emptyQueue = (): SongQueue => ({ songs: [], currentIndex: -1, source: '', history: [] });
export const clearQueue = (queue: SongQueue): SongQueue => ({ songs: [], currentIndex: -1, source: '', history: queue.history });
const sameSong = (left: Song, right: Song) => left.id === right.id && left.source_url === right.source_url;

export function addSongToQueue(queue: SongQueue, song: Song): SongQueue {
  if (queue.songs.some(item => sameSong(item, song))) return queue;
  if (queue.currentIndex < 0) return { ...queue, songs: [...queue.songs, song], source: 'Your queue' };
  return { ...queue, songs: [...queue.songs, song], source: 'Your queue' };
}

export const queueHasUpcoming = (queue: SongQueue): boolean => queue.currentIndex >= 0 && queue.currentIndex < queue.songs.length - 1;
export const queueNeedsFallback = (queue: SongQueue): boolean => queue.songs.length === 0 || (queue.currentIndex >= 0 && !queueHasUpcoming(queue));

/** Starts a queue at the selected song while preserving the source collection order. */
export function queueFromSource(songs: Song[], selected: Song, source: string): SongQueue {
  const currentIndex = songs.findIndex(song => sameSong(song, selected));
  return { songs: currentIndex >= 0 ? songs : [selected, ...songs], currentIndex: Math.max(0, currentIndex), source, history: [] };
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
  if (!songs.length) return clearQueue(queue);
  const currentIndex = index < queue.currentIndex ? queue.currentIndex - 1 : index === queue.currentIndex ? Math.min(index, songs.length - 1) : queue.currentIndex;
  return { ...queue, songs, currentIndex };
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
    return value && Array.isArray(value.songs) && Array.isArray(value.history) && Number.isInteger(value.currentIndex) ? value : emptyQueue();
  } catch { return emptyQueue(); }
}

export const saveQueue = (queue: SongQueue): void => localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
