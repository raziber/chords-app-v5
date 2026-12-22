import { describe, expect, it } from 'vitest';
import { loadSongHistory, recordSong, removeSongFromHistory, saveSongHistory } from './songHistory';
import type { Song } from './types';

const song = (id: string, source_url?: string): Song => ({ id, title: `Song ${id}`, artist: 'Artist', source_url });

describe('song history', () => {
  it('keeps repeated plays as separate newest-first events', () => {
    const history = recordSong(recordSong([song('a')], song('b')), song('a'));
    expect(history.map(item => item.id)).toEqual(['a', 'b', 'a']);
  });

  it('distinguishes provider versions that share an id', () => {
    const history = recordSong([song('1', 'https://one.example/song')], song('1', 'https://two.example/song'));
    expect(history).toHaveLength(2);
  });

  it('persists, reloads, and clears browser-local history', () => {
    const values = new Map<string, string>();
    const storage = {
      getItem: (key: string) => values.get(key) ?? null,
      setItem: (key: string, value: string) => values.set(key, value),
    };
    saveSongHistory([song('a')], storage);
    expect(loadSongHistory(storage)).toEqual([song('a')]);
    saveSongHistory([], storage);
    expect(loadSongHistory(storage)).toEqual([]);
  });

  it('ignores malformed stored values', () => {
    expect(loadSongHistory({ getItem: () => '{bad json' })).toEqual([]);
    expect(loadSongHistory({ getItem: () => JSON.stringify([{ id: 'a' }, song('b')]) })).toEqual([song('b')]);
  });

  it('removes all history entries for a deleted song', () => {
    const history = [song('a'), song('b'), song('a')];
    expect(removeSongFromHistory(history, 'a')).toEqual([song('b')]);
  });
});
