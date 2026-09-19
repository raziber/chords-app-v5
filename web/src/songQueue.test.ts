import { describe, expect, it } from 'vitest';
import { addSongToQueue, moveQueue, queueFromSource, queueHasUpcoming, queueNeedsFallback, removeQueuedSong, reorderQueuedSong } from './songQueue';
import type { Song } from './types';

const song = (id: string): Song => ({ id, title: `Song ${id}`, artist: 'Artist' });

describe('song queue', () => {
  it('starts at the selected song in source order', () => {
    const queue = queueFromSource([song('a'), song('b'), song('c')], song('b'), 'Playlist');
    expect(queue.currentIndex).toBe(1);
    expect(queue.songs.map(item => item.id)).toEqual(['a', 'b', 'c']);
  });
  it('records the previous song when moving', () => {
    const queue = moveQueue(queueFromSource([song('a'), song('b')], song('a'), 'Search'), 1);
    expect(queue.history.map(item => item.id)).toEqual(['a']);
  });
  it('keeps the active song selected while reordering and removing earlier songs', () => {
    const initial = queueFromSource([song('a'), song('b'), song('c')], song('b'), 'Playlist');
    const reordered = reorderQueuedSong(initial, 1, 2);
    expect(reordered.songs[reordered.currentIndex].id).toBe('b');
    expect(removeQueuedSong(reordered, 0).songs[0].id).toBe('c');
  });
  it('selects a neighboring song when the active entry is removed', () => {
    const queue = removeQueuedSong(queueFromSource([song('a'), song('b')], song('b'), 'Playlist'), 1);
    expect(queue.songs[queue.currentIndex].id).toBe('a');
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
});
