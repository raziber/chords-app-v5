import { describe, expect, it } from 'vitest';
import { activateQueuedSong, addSongToQueue, isUnavailableSongError, openFirstAvailableQueuedSong, playSongNext, queueFromSource, queueHasNext, queueHasUpcoming, queueNeedsFallback, queueWithCurrentSong, removeQueuedSong, reorderQueuedSong, restoreQueuedSong } from './songQueue';
import type { Song } from './types';

const song = (id: string): Song => ({ id, title: `Song ${id}`, artist: 'Artist' });

describe('song queue', () => {
  it('distinguishes unavailable songs from temporary and authentication failures', () => {
    expect(isUnavailableSongError(new Error('404: song not found'))).toBe(true);
    expect(isUnavailableSongError(new Error('CACHE_MISS'))).toBe(true);
    expect(isUnavailableSongError(new Error('Your session expired.'))).toBe(false);
    expect(isUnavailableSongError(new TypeError('Failed to fetch'))).toBe(false);
  });
  it('skips missing songs and opens the next available queue entry', async () => {
    const attempts: string[] = [];
    const result = await openFirstAvailableQueuedSong(
      { songs: [song('missing'), song('available'), song('later')], currentIndex: 0, source: 'Your queue', history: [], fallbackSongs: [] },
      async item => { attempts.push(item.id); return item.id === 'missing' ? 'unavailable' : 'opened'; },
    );
    expect(attempts).toEqual(['missing', 'available']);
    expect(result.queue.songs.map(item => item.id)).toEqual(['available', 'later']);
    expect(result.skipped).toBe(1);
    expect(result.result).toBe('opened');
  });
  it('does not remove a queued song after a temporary failure', async () => {
    const initial = { songs: [song('a'), song('b')], currentIndex: 0, source: 'Your queue', history: [], fallbackSongs: [] };
    const result = await openFirstAvailableQueuedSong(initial, async () => 'failed');
    expect(result.queue).toBe(initial);
    expect(result.skipped).toBe(0);
  });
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
  it('builds one persistent queue without adding duplicates', () => {
    const first = addSongToQueue({ songs: [], currentIndex: -1, source: '', history: [], fallbackSongs: [] }, song('a'));
    const second = addSongToQueue(addSongToQueue(first, song('b')), song('a'));
    expect(second.songs.map(item => item.id)).toEqual(['a', 'b']);
    expect(second.currentIndex).toBe(-1);
    expect(queueHasUpcoming(second)).toBe(false);
    expect(queueNeedsFallback(second)).toBe(false);
  });
  it('places Play Next directly after the active song and moves an existing copy', () => {
    const initial = { songs: [song('a'), song('b'), song('c')], currentIndex: 0, source: 'Playlist', history: [], fallbackSongs: [song('d')] };
    expect(playSongNext(initial, song('c')).songs.map(item => item.id)).toEqual(['a', 'c', 'b']);
    expect(playSongNext(initial, song('d')).fallbackSongs).toEqual([]);
    expect(playSongNext(initial, song('a'))).toBe(initial);
  });
  it('places Play Next first when the queue has not started', () => {
    const queue = playSongNext({ songs: [song('b')], currentIndex: -1, source: 'Your queue', history: [], fallbackSongs: [] }, song('a'));
    expect(queue.songs.map(item => item.id)).toEqual(['a', 'b']);
    expect(queue.currentIndex).toBe(-1);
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
});
