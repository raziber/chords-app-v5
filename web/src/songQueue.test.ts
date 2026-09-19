import { describe, expect, it } from 'vitest';
import { activateQueuedSong, addSongToQueue, moveQueue, queueFromSource, queueHasUpcoming, queueNeedsFallback, queueWithCurrentSong, removeQueuedSong, reorderQueuedSong } from './songQueue';
import type { Song } from './types';

const song = (id: string): Song => ({ id, title: `Song ${id}`, artist: 'Artist' });

describe('song queue', () => {
  it('starts at the selected song in source order', () => {
    const queue = queueFromSource([song('a'), song('b'), song('c')], song('b'), 'Playlist');
    expect(queue.currentIndex).toBe(0);
    expect(queue.songs.map(item => item.id)).toEqual(['b', 'c']);
  });
  it('records the previous song when moving', () => {
    const queue = moveQueue(queueFromSource([song('a'), song('b')], song('a'), 'Search'), 1);
    expect(queue.history.map(item => item.id)).toEqual(['a']);
  });
  it('keeps the active song selected while reordering upcoming songs', () => {
    const initial = queueFromSource([song('a'), song('b'), song('c')], song('a'), 'Playlist');
    const reordered = reorderQueuedSong(initial, 1, 2);
    expect(reordered.songs[reordered.currentIndex].id).toBe('a');
    expect(removeQueuedSong(reordered, 0).songs[0].id).toBe('c');
  });
  it('selects a neighboring song when the active entry is removed', () => {
    const queue = removeQueuedSong(queueFromSource([song('a'), song('b')], song('a'), 'Playlist'), 0);
    expect(queue.songs[queue.currentIndex].id).toBe('b');
  });
  it('builds one persistent queue without adding duplicates', () => {
    const first = addSongToQueue({ songs: [], currentIndex: -1, source: '', history: [] }, song('a'));
    const second = addSongToQueue(addSongToQueue(first, song('b')), song('a'));
    expect(second.songs.map(item => item.id)).toEqual(['a', 'b']);
    expect(second.currentIndex).toBe(-1);
    expect(queueHasUpcoming(second)).toBe(false);
    expect(queueNeedsFallback(second)).toBe(false);
  });
  it('uses playlist fallback only for an empty or exhausted active queue', () => {
    expect(queueNeedsFallback({ songs: [], currentIndex: -1, source: '', history: [] })).toBe(true);
    expect(queueNeedsFallback(queueFromSource([song('a'), song('b')], song('a'), 'Playlist'))).toBe(false);
    expect(queueNeedsFallback(queueFromSource([song('a'), song('b')], song('b'), 'Playlist'))).toBe(true);
  });
  it('consumes songs above a selected queue entry', () => {
    const queue = activateQueuedSong({ songs: [song('a'), song('b'), song('c')], currentIndex: 0, source: 'Queue', history: [] }, 1);
    expect(queue.songs.map(item => item.id)).toEqual(['b', 'c']);
    expect(queue.currentIndex).toBe(0);
    expect(queue.history.map(item => item.id)).toEqual(['a']);
  });
  it('shows an independently opened song as current ahead of queued songs', () => {
    const queue = queueWithCurrentSong({ songs: [song('b'), song('c')], currentIndex: -1, source: 'Your queue', history: [] }, song('a'));
    expect(queue.songs.map(item => item.id)).toEqual(['a', 'b', 'c']);
    expect(queue.currentIndex).toBe(0);
  });
});
