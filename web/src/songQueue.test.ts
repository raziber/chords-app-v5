import { describe, expect, it } from 'vitest';
import { activateQueuedSong, addSongToQueue, insertHistorySongIntoQueue, queueEntryKey, queueFromSource, queueHasNext, queueHasUpcoming, queueNeedsFallback, queueWithCurrentSong, removeQueuedSong, removeSongFromQueue, reorderQueuedSong, restoreQueuedSong } from './songQueue';
import type { Song } from './types';

const song = (id: string): Song => ({ id, title: `Song ${id}`, artist: 'Artist' });

describe('song queue', () => {
  it('starts at the selected song in source order', () => {
    const queue = queueFromSource([song('a'), song('b'), song('c')], song('b'), 'Playlist');
    expect(queue.currentIndex).toBe(0);
    expect(queue.songs.map(item => item.id)).toEqual(['b']);
    expect(queue.fallbackSongs.map(item => item.id)).toEqual(['c']);
  });
  it('records the previous song when advancing to fallback playback', () => {
    const queue = activateQueuedSong(queueFromSource([song('a'), song('b')], song('a'), 'Playlist'), 1);
    expect(queue.history.map(item => item.id)).toEqual(['a']);
  });
  it('returns to queue history without losing the current song', () => {
    const advanced = activateQueuedSong(queueFromSource([song('a'), song('b')], song('a'), 'Playlist'), 1);
    const restored = restoreQueuedSong(advanced, 0);
    expect(restored.songs.map(item => item.id)).toEqual(['a', 'b']);
    expect(restored.history).toEqual([]);
    expect(activateQueuedSong(restored, 1).history.map(item => item.id)).toEqual(['a']);
  });
  it('keeps the active song selected while reordering upcoming songs', () => {
    const initial = { songs: [song('a'), song('b'), song('c')], currentIndex: 0, source: 'Your queue', history: [], fallbackSongs: [] };
    const reordered = reorderQueuedSong(initial, 1, 2);
    expect(reordered.songs[reordered.currentIndex].id).toBe('a');
    expect(removeQueuedSong(reordered, 0).songs[0].id).toBe('c');
  });
  it('selects a neighboring song when the active entry is removed', () => {
    const queue = removeQueuedSong(queueFromSource([song('a'), song('b')], song('a'), 'Playlist'), 0);
    expect(queue.songs[queue.currentIndex].id).toBe('b');
  });
  it('allows repeat songs in the queue with unique per-entry keys', () => {
    const first = addSongToQueue({ songs: [], currentIndex: -1, source: '', history: [], fallbackSongs: [] }, song('a'));
    const second = addSongToQueue(addSongToQueue(first, song('b')), song('a'));
    expect(second.songs.map(item => item.id)).toEqual(['a', 'b', 'a']);
    expect(second.currentIndex).toBe(-1);
    expect(queueHasUpcoming(second)).toBe(false);
    expect(queueNeedsFallback(second)).toBe(false);

    const keys = second.songs.map((_, index) => queueEntryKey(second, index));
    expect(new Set(keys).size).toBe(3);

    // Reordering carries each entry's unique key with it.
    const reordered = reorderQueuedSong(second, 0, 2);
    expect(reordered.songs.map(item => item.id)).toEqual(['b', 'a', 'a']);
    expect(queueEntryKey(reordered, 2)).toBe(keys[0]);
    expect(queueEntryKey(reordered, 1)).toBe(keys[2]);

    // Removing one repeat keeps the other occurrence and its key intact.
    const removedFirst = removeQueuedSong(reordered, 1);
    expect(removedFirst.songs.map(item => item.id)).toEqual(['b', 'a']);
    expect(queueEntryKey(removedFirst, 1)).toBe(keys[0]);
  });

  it('preserves queued repeat songs when restoring history or opening another song', () => {
    const withRepeat = {
      songs: [song('b'), song('a'), song('c')],
      currentIndex: 0,
      source: 'Your queue',
      history: [song('a')],
      fallbackSongs: [],
    };
    const restored = restoreQueuedSong(withRepeat, 0);
    expect(restored.songs.map(item => item.id)).toEqual(['a', 'b', 'a', 'c']);
    expect(new Set(restored.songs.map((_, index) => queueEntryKey(restored, index))).size).toBe(4);

    const openedSameAsQueued = queueWithCurrentSong(withRepeat, song('a'));
    expect(openedSameAsQueued.songs.map(item => item.id)).toEqual(['a', 'a', 'c']);
    expect(openedSameAsQueued.currentIndex).toBe(0);

    const playlistWithRepeats = queueFromSource([song('a'), song('b'), song('a')], song('a'), 'Setlist');
    expect(playlistWithRepeats.songs.map(item => item.id)).toEqual(['a']);
    expect(playlistWithRepeats.fallbackSongs.map(item => item.id)).toEqual(['b', 'a']);
  });
  it('uses playlist fallback only for an empty or exhausted active queue', () => {
    expect(queueNeedsFallback({ songs: [], currentIndex: -1, source: '', history: [], fallbackSongs: [] })).toBe(true);
    expect(queueNeedsFallback(queueFromSource([song('a'), song('b')], song('a'), 'Playlist'))).toBe(false);
    expect(queueNeedsFallback(queueFromSource([song('a'), song('b')], song('b'), 'Playlist'))).toBe(true);
  });
  it('consumes songs above a selected queue entry', () => {
    const queue = activateQueuedSong({ songs: [song('a'), song('b'), song('c')], currentIndex: 0, source: 'Queue', history: [], fallbackSongs: [] }, 1);
    expect(queue.songs.map(item => item.id)).toEqual(['b', 'c']);
    expect(queue.currentIndex).toBe(0);
    expect(queue.history.map(item => item.id)).toEqual(['a']);
  });
  it('shows an independently opened song as current ahead of queued songs', () => {
    const queue = queueWithCurrentSong({ songs: [song('b'), song('c')], currentIndex: -1, source: 'Your queue', history: [], fallbackSongs: [] }, song('a'));
    expect(queue.songs.map(item => item.id)).toEqual(['a', 'b', 'c']);
    expect(queue.currentIndex).toBe(0);
  });
  it('keeps playlist fallback hidden until the visible queue ends', () => {
    const queue = queueFromSource([song('a'), song('b'), song('c')], song('a'), 'Playlist');
    expect(queue.songs.map(item => item.id)).toEqual(['a']);
    expect(queue.fallbackSongs.map(item => item.id)).toEqual(['b', 'c']);
    expect(queueHasUpcoming(queue)).toBe(false);
    expect(queueHasNext(queue)).toBe(true);
    const advanced = activateQueuedSong(queue, 1);
    expect(advanced.songs.map(item => item.id)).toEqual(['b']);
    expect(advanced.fallbackSongs.map(item => item.id)).toEqual(['c']);
  });
  it('removes a deleted song across active queue, history, and fallback songs', () => {
    const queue = {
      songs: [song('a'), song('b'), song('c')],
      currentIndex: 1,
      source: 'My songs',
      history: [song('b'), song('d')],
      fallbackSongs: [song('b'), song('e')],
    };
    const cleaned = removeSongFromQueue(queue, 'b');
    expect(cleaned.songs.map(item => item.id)).toEqual(['a', 'c']);
    expect(cleaned.currentIndex).toBe(1);
    expect(cleaned.history.map(item => item.id)).toEqual(['d']);
    expect(cleaned.fallbackSongs.map(item => item.id)).toEqual(['e']);
  });
  it('appends or inserts recently played songs into Up Next without displacing Now Playing', () => {
    const base = {
      songs: [song('now'), song('u1'), song('u2')],
      currentIndex: 0,
      source: 'Playlist',
      history: [song('h1'), song('h2')],
      fallbackSongs: [],
    };
    // Appends to end when targetIndex is omitted.
    const appended = insertHistorySongIntoQueue(base, 1);
    expect(appended.songs.map(item => item.id)).toEqual(['now', 'u1', 'u2', 'h2']);
    expect(appended.currentIndex).toBe(0);
    expect(appended.history.map(item => item.id)).toEqual(['h1', 'h2']);

    // Allows adding the same recently played song multiple times.
    const repeatedAppend = insertHistorySongIntoQueue(appended, 1);
    expect(repeatedAppend.songs.map(item => item.id)).toEqual(['now', 'u1', 'u2', 'h2', 'h2']);
    expect(queueEntryKey(repeatedAppend, 3)).not.toBe(queueEntryKey(repeatedAppend, 4));

    // Inserts at a specific drag-drop slot in Up Next and clamps above Now Playing.
    const insertedMiddle = insertHistorySongIntoQueue(base, 0, 2);
    expect(insertedMiddle.songs.map(item => item.id)).toEqual(['now', 'u1', 'h1', 'u2']);

    const clampedAfterNow = insertHistorySongIntoQueue(base, 0, 0);
    expect(clampedAfterNow.songs.map(item => item.id)).toEqual(['now', 'h1', 'u1', 'u2']);

    // Drag-dropping an already-queued history song inserts a new repeat entry at the target position.
    const insertedRepeatAtTarget = insertHistorySongIntoQueue(appended, 1, 1);
    expect(insertedRepeatAtTarget.songs.map(item => item.id)).toEqual(['now', 'h2', 'u1', 'u2', 'h2']);
    expect(queueEntryKey(insertedRepeatAtTarget, 1)).not.toBe(queueEntryKey(insertedRepeatAtTarget, 4));

    // Works when queue is completely empty.
    const fromEmpty = insertHistorySongIntoQueue(
      { songs: [], currentIndex: -1, source: '', history: [song('h1')], fallbackSongs: [] },
      0,
    );
    expect(fromEmpty.songs.map(item => item.id)).toEqual(['h1']);
    expect(fromEmpty.currentIndex).toBe(-1);
  });
});
