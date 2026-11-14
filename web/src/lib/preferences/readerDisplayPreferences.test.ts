import { describe, expect, it, vi } from 'vitest';
import { captureReaderPosition, DEFAULT_READER_DISPLAY_PREFERENCES, getReaderDisplayPreferences, READER_DISPLAY_STORAGE_KEY, restoredReaderScrollY, saveReaderDisplayPreferences } from './readerDisplayPreferences';

describe('reader display preferences', () => {
  it('loads independently stored lyric and chord sizes', () => {
    const storage = { getItem: () => JSON.stringify({ lyrics: 18, chords: 13 }) };
    expect(getReaderDisplayPreferences(storage)).toEqual({ lyrics: 18, chords: 13 });
  });

  it('uses safe defaults for missing, malformed, or out-of-range values', () => {
    expect(getReaderDisplayPreferences({ getItem: () => '{broken' })).toEqual(DEFAULT_READER_DISPLAY_PREFERENCES);
    expect(getReaderDisplayPreferences({ getItem: () => JSON.stringify({ lyrics: 99, chords: 17 }) })).toEqual({ lyrics: 15, chords: 17 });
  });

  it('persists both sizes together', () => {
    const setItem = vi.fn();
    saveReaderDisplayPreferences({ lyrics: 16, chords: 20 }, { setItem });
    expect(setItem).toHaveBeenCalledWith(READER_DISPLAY_STORAGE_KEY, JSON.stringify({ lyrics: 16, chords: 20 }));
  });
});

describe('reader position preservation', () => {
  it('keeps the same proportional song position after a display reflow', () => {
    const snapshot = captureReaderPosition({ scrollY: 700, viewportHeight: 800, sheetTop: 400, sheetHeight: 2000 });
    expect(snapshot).toEqual({ kind: 'sheet', progress: 0.29 });
    expect(restoredReaderScrollY(snapshot, { viewportHeight: 800, sheetTop: 400, sheetHeight: 3000 })).toBe(990);
  });

  it('keeps the page position unchanged when the reading point is above the song sheet', () => {
    const snapshot = captureReaderPosition({ scrollY: 100, viewportHeight: 600, sheetTop: 500, sheetHeight: 2000 });
    expect(restoredReaderScrollY(snapshot, { viewportHeight: 600, sheetTop: 500, sheetHeight: 3000 })).toBe(100);
  });
});
