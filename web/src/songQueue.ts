import type { Song } from './types';

export type SongQueue = {
  songs: Song[];
  currentIndex: number;
  source: string;
  history: Song[];
  fallbackSongs: Song[];
  /** Unique per-entry identifiers aligned 1:1 with `songs` so repeated songs keep stable keys. */
  entryIds?: string[];
};

const STORAGE_KEY = 'chords.songQueue';
let entryIdSerial = 0;

function createQueueEntryId(): string {
  entryIdSerial += 1;
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `q-${Date.now().toString(36)}-${entryIdSerial}`;
}

function ensureEntryIds(queue: SongQueue): string[] {
  const existing = queue.entryIds;
  const seen = new Set<string>();
  return queue.songs.map((_, index) => {
    const candidate = existing?.[index];
    if (typeof candidate === 'string' && candidate && !seen.has(candidate)) {
      seen.add(candidate);
      return candidate;
    }
    const fresh = createQueueEntryId();
    seen.add(fresh);
    return fresh;
  });
}

/** Returns a unique, stable key for the queue entry at `index`, supporting duplicate songs. */
export function queueEntryKey(queue: SongQueue, index: number): string {
  const id = queue.entryIds?.[index];
  if (typeof id === 'string' && id) return id;
  const song = queue.songs[index];
  return `${song?.id ?? ''}-${song?.source_url ?? ''}-${index}`;
}

export const emptyQueue = (): SongQueue => ({
  songs: [],
  currentIndex: -1,
  source: '',
  history: [],
  fallbackSongs: [],
  entryIds: [],
});

export const clearQueue = (queue: SongQueue): SongQueue => {
  if (queue.currentIndex >= 0 && queue.songs[queue.currentIndex]) {
    const ids = ensureEntryIds(queue);
    return {
      ...queue,
      songs: [queue.songs[queue.currentIndex]],
      currentIndex: 0,
      source: 'Your queue',
      fallbackSongs: [],
      entryIds: [ids[queue.currentIndex]],
    };
  }
  return {
    songs: [],
    currentIndex: -1,
    source: '',
    history: queue.history,
    fallbackSongs: [],
    entryIds: [],
  };
};

const sameSong = (left: Song, right: Song) => left.id === right.id && left.source_url === right.source_url;

/** Appends a song to the end of the queue, allowing the same song to be queued multiple times. */
export function addSongToQueue(queue: SongQueue, song: Song): SongQueue {
  const entryIds = [...ensureEntryIds(queue), createQueueEntryId()];
  return { ...queue, songs: [...queue.songs, song], source: 'Your queue', entryIds };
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
  const insertAt = targetIndex === undefined
    ? queue.songs.length
    : Math.max(minIndex, Math.min(queue.songs.length, targetIndex));
  const songs = [...queue.songs];
  const entryIds = ensureEntryIds(queue);
  songs.splice(insertAt, 0, song);
  entryIds.splice(insertAt, 0, createQueueEntryId());
  return { ...queue, songs, source: 'Your queue', entryIds };
}

export const queueHasUpcoming = (queue: SongQueue): boolean => queue.currentIndex >= 0 && queue.currentIndex < queue.songs.length - 1;
export const queueHasNext = (queue: SongQueue): boolean => queueHasUpcoming(queue) || queue.fallbackSongs.length > 0;
export const queueNeedsFallback = (queue: SongQueue): boolean => queue.songs.length === 0 || (queue.currentIndex >= 0 && !queueHasNext(queue));

/** Starts a queue at the selected song while preserving the source collection order. */
export function queueFromSource(songs: Song[], selected: Song, source: string): SongQueue {
  const currentIndex = songs.findIndex(song => sameSong(song, selected));
  return {
    songs: [selected],
    currentIndex: 0,
    source,
    history: [],
    fallbackSongs: currentIndex >= 0 ? songs.slice(currentIndex + 1) : songs,
    entryIds: [createQueueEntryId()],
  };
}

/** Makes a queued song current and consumes every entry that preceded it. */
export function activateQueuedSong(queue: SongQueue, index: number): SongQueue {
  if (index === queue.songs.length && queue.fallbackSongs.length > 0) {
    const current = queue.currentIndex >= 0 ? queue.songs[queue.currentIndex] : undefined;
    const history = current ? [...queue.history.filter(song => !sameSong(song, current)), current].slice(-20) : queue.history;
    return {
      ...queue,
      songs: [queue.fallbackSongs[0]],
      currentIndex: 0,
      history,
      fallbackSongs: queue.fallbackSongs.slice(1),
      entryIds: [createQueueEntryId()],
    };
  }
  if (index < 0 || index >= queue.songs.length) return queue;
  const current = queue.currentIndex >= 0 ? queue.songs[queue.currentIndex] : undefined;
  const history = current && index !== queue.currentIndex
    ? [...queue.history.filter(song => !sameSong(song, current)), current].slice(-20)
    : queue.history;
  const entryIds = ensureEntryIds(queue).slice(index);
  return { ...queue, songs: queue.songs.slice(index), currentIndex: 0, history, entryIds };
}

/** Restores a previously played queue entry and keeps the current and upcoming entries intact. */
export function restoreQueuedSong(queue: SongQueue, historyIndex: number): SongQueue {
  if (historyIndex < 0 || historyIndex >= queue.history.length) return queue;
  const selected = queue.history[historyIndex];
  const ids = ensureEntryIds(queue);
  const start = queue.currentIndex >= 0 ? queue.currentIndex : 0;
  const currentAndUpcoming = queue.songs.slice(start);
  const remainingIds = ids.slice(start);
  return {
    ...queue,
    songs: [selected, ...currentAndUpcoming],
    currentIndex: 0,
    history: queue.history.filter((_, index) => index !== historyIndex),
    entryIds: [createQueueEntryId(), ...remainingIds],
  };
}

/** Ensures an independently opened reader song is current while preserving queued upcoming songs. */
export function queueWithCurrentSong(queue: SongQueue, song: Song): SongQueue {
  const current = queue.currentIndex >= 0 ? queue.songs[queue.currentIndex] : undefined;
  if (current && sameSong(current, song)) return queue;
  const history = current ? [...queue.history.filter(item => !sameSong(item, current)), current].slice(-20) : queue.history;
  const start = queue.currentIndex >= 0 ? queue.currentIndex + 1 : 0;
  const upcoming = queue.songs.slice(start);
  const upcomingIds = ensureEntryIds(queue).slice(start);
  return {
    ...queue,
    songs: [song, ...upcoming],
    currentIndex: 0,
    history,
    entryIds: [createQueueEntryId(), ...upcomingIds],
  };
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
  const entryIds = ensureEntryIds(queue).filter((_, songIndex) => songIndex !== index);
  if (!songs.length) return queue.fallbackSongs.length > 0
    ? {
      ...queue,
      songs: [queue.fallbackSongs[0]],
      currentIndex: 0,
      fallbackSongs: queue.fallbackSongs.slice(1),
      entryIds: [createQueueEntryId()],
    }
    : { ...queue, songs: [], currentIndex: -1, entryIds: [] };
  const currentIndex = index < queue.currentIndex ? queue.currentIndex - 1 : index === queue.currentIndex ? Math.min(index, songs.length - 1) : queue.currentIndex;
  return { ...queue, songs, currentIndex, entryIds };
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
  const entryIds = ensureEntryIds(queue), [movedId] = entryIds.splice(from, 1); entryIds.splice(to, 0, movedId);
  let currentIndex = queue.currentIndex;
  if (from === currentIndex) currentIndex = to;
  else if (from < currentIndex && to >= currentIndex) currentIndex--;
  else if (from > currentIndex && to <= currentIndex) currentIndex++;
  return { ...queue, songs, currentIndex, entryIds };
}

export function loadQueue(): SongQueue {
  try {
    const value = JSON.parse(localStorage.getItem(STORAGE_KEY) || 'null') as SongQueue | null;
    if (!value || !Array.isArray(value.songs) || !Array.isArray(value.history) || !Number.isInteger(value.currentIndex)) {
      return emptyQueue();
    }
    const normalized: SongQueue = {
      ...value,
      fallbackSongs: Array.isArray(value.fallbackSongs) ? value.fallbackSongs : [],
    };
    return { ...normalized, entryIds: ensureEntryIds(normalized) };
  } catch { return emptyQueue(); }
}

export const saveQueue = (queue: SongQueue): void => localStorage.setItem(STORAGE_KEY, JSON.stringify(queue));
