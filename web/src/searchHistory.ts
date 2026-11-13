const STORAGE_KEY = 'chords.searchHistory';
const MAX_HISTORY_LENGTH = 10;

type ReadableStorage = Pick<Storage, 'getItem'>;
type WritableStorage = Pick<Storage, 'setItem'>;

const defaultStorage = () => typeof localStorage === 'undefined' ? undefined : localStorage;
const normalized = (query: string) => query.trim().replace(/\s+/g, ' ');

/** Loads browser-local recent searches in newest-first order. */
export function loadSearchHistory(storage: ReadableStorage | undefined = defaultStorage()): string[] {
  if (!storage) return [];
  try {
    const value = JSON.parse(storage.getItem(STORAGE_KEY) || '[]') as unknown;
    return Array.isArray(value) ? value.filter(item => typeof item === 'string').map(normalized).filter(Boolean).slice(0, MAX_HISTORY_LENGTH) : [];
  } catch {
    return [];
  }
}

/** Records a completed query once, moving case-insensitive repeats to the front. */
export function recordSearch(history: string[], query: string): string[] {
  const value = normalized(query);
  if (!value) return history;
  return [value, ...history.filter(item => normalized(item).toLocaleLowerCase() !== value.toLocaleLowerCase())].slice(0, MAX_HISTORY_LENGTH);
}

export const removeSearch = (history: string[], query: string): string[] =>
  history.filter(item => item !== query);

export function saveSearchHistory(history: string[], storage: WritableStorage | undefined = defaultStorage()): void {
  storage?.setItem(STORAGE_KEY, JSON.stringify(history));
  if (typeof window !== 'undefined') window.dispatchEvent(new Event('chords:search-history'));
}
