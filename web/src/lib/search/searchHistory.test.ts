import { describe, expect, it } from 'vitest';
import { loadSearchHistory, recordSearch, removeSearch, saveSearchHistory } from './searchHistory';

describe('search history', () => {
  it('normalizes searches, removes case-insensitive duplicates, and keeps the newest first', () => {
    const history = recordSearch(recordSearch(['older'], '  The   Beatles  '), 'the beatles');
    expect(history).toEqual(['the beatles', 'older']);
  });

  it('supports removing individual entries', () => {
    expect(removeSearch(['one', 'two'], 'one')).toEqual(['two']);
  });

  it('persists, reloads, clears, and ignores malformed data', () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
    saveSearchHistory(['one'], storage);
    expect(loadSearchHistory(storage)).toEqual(['one']);
    saveSearchHistory([], storage);
    expect(loadSearchHistory(storage)).toEqual([]);
    expect(loadSearchHistory({ getItem: () => '{bad json' })).toEqual([]);
  });
});
