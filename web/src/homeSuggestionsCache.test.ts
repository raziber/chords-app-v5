import { describe, expect, it } from 'vitest';
import { displayedHomeSuggestions, loadCachedHomeSuggestions, saveCachedHomeSuggestions } from './homeSuggestionsCache';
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

  it('keeps showing the cached list while seeds are unchanged, so fetches cannot swap songs', () => {
    const cached = { seedKey: 'h1', songs: [song('h1'), song('r1')] };
    expect(displayedHomeSuggestions(cached, 'h1', [song('h1'), song('h2')]).map(item => item.id)).toEqual(['h1', 'r1']);
  });

  it('recomputes live when listening history changed the seeds', () => {
    const cached = { seedKey: 'h1', songs: [song('h1'), song('r1')] };
    expect(displayedHomeSuggestions(cached, 'h9|h1', [song('h9'), song('h1')]).map(item => item.id)).toEqual(['h9', 'h1']);
    expect(displayedHomeSuggestions(undefined, 'h1', [song('h1')]).map(item => item.id)).toEqual(['h1']);
  });

  it('ignores corrupt or empty cache entries', () => {
    const storage = memoryStorage();
    storage.setItem('chords.homeSuggestions', '{broken');
    expect(loadCachedHomeSuggestions(storage)).toBeUndefined();
    saveCachedHomeSuggestions('h1', [], storage);
    expect(loadCachedHomeSuggestions(storage)).toBeUndefined();
  });
});
