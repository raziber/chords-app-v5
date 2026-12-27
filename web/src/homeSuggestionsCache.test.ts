import { describe, expect, it } from 'vitest';
import { selectHomeSuggestionSnapshot, loadCachedHomeSuggestions, saveCachedHomeSuggestions } from './homeSuggestionsCache';
import type { Song } from './types';

const song = (id: string): Song => ({ id, title: `Song ${id}`, artist: 'Artist' });
const memoryStorage = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => void values.set(key, value),
  };
};

describe('home suggestions cache', () => {
  it('round-trips the blended list with its seed key', () => {
    const storage = memoryStorage();
    saveCachedHomeSuggestions('h1|h2', [song('h1'), song('r1')], storage);
    expect(loadCachedHomeSuggestions(storage)).toEqual({ seedKey: 'h1|h2', songs: [song('h1'), song('r1')] });
  });

  it('keeps the cached list through asynchronous preference, library, and pool changes', () => {
    const cached = { seedKey: 'h1', songs: [song('h1'), song('r1')] };
    const first = selectHomeSuggestionSnapshot(undefined, 1, cached, 'h1', [song('h1')], false);
    expect(first?.songs.map(item => item.id)).toEqual(['h1', 'r1']);
    expect(selectHomeSuggestionSnapshot(first, 1, cached, 'h9', [song('h9'), song('r2')], true)).toBe(first);
  });

  it('waits for complete inputs on a cold visit, then preserves the first visible list', () => {
    const stale = { seedKey: 'old', songs: [song('old')] };
    expect(selectHomeSuggestionSnapshot(undefined, 2, stale, 'h1', [song('h1')], false)).toBeUndefined();
    expect(selectHomeSuggestionSnapshot(undefined, 2, undefined, 'h1', [song('h1'), song('saved')], false)).toBeUndefined();
    const first = selectHomeSuggestionSnapshot(undefined, 2, undefined, 'h1', [song('h1'), song('r1')], true);
    expect(first?.songs.map(item => item.id)).toEqual(['h1', 'r1']);
    expect(selectHomeSuggestionSnapshot(first, 2, undefined, 'h1', [song('r2')], true)).toBe(first);
  });

  it('refreshes on a new visit and does not freeze an empty initial list', () => {
    const previous = { visit: 1, songs: [song('old')] };
    expect(selectHomeSuggestionSnapshot(previous, 2, undefined, 'h2', [], true)).toBeUndefined();
    expect(selectHomeSuggestionSnapshot(previous, 2, undefined, 'h2', [song('new')], true)).toEqual({ visit: 2, songs: [song('new')] });
  });

  it('ignores corrupt or empty cache entries', () => {
    const storage = memoryStorage();
    storage.setItem('chords.homeSuggestions', '{broken');
    expect(loadCachedHomeSuggestions(storage)).toBeUndefined();
    saveCachedHomeSuggestions('h1', [], storage);
    expect(loadCachedHomeSuggestions(storage)).toBeUndefined();
  });
});
