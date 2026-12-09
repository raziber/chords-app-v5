import { describe, expect, it, vi } from 'vitest';
import { captureReaderPosition, DEFAULT_READER_DISPLAY_PREFERENCES, getReaderDisplayPreferences, READER_DISPLAY_STORAGE_KEY, restoredReaderScrollY, saveReaderDisplayPreferences } from './readerDisplayPreferences';

describe('reader display preferences', () => {
  it('loads independently stored lyric and chord sizes', () => {
    const storage = { getItem: () => JSON.stringify({ lyrics: 18, chords: 13 }) };
    expect(getReaderDisplayPreferences(storage)).toEqual({ ...DEFAULT_READER_DISPLAY_PREFERENCES, lyrics: 18, chords: 13 });
  });

  it('uses safe defaults for missing, malformed, or out-of-range values', () => {
    expect(getReaderDisplayPreferences({ getItem: () => '{broken' })).toEqual(DEFAULT_READER_DISPLAY_PREFERENCES);
    expect(getReaderDisplayPreferences({ getItem: () => JSON.stringify({ lyrics: 99, chords: 17, sectionGap: 20 }) })).toEqual({ ...DEFAULT_READER_DISPLAY_PREFERENCES, chords: 17 });
    expect(getReaderDisplayPreferences({ getItem: () => JSON.stringify({ lyrics: 18, chords: 13, heading: 16, chordGap: 12, lineGap: 80, headingGap: 4, sectionEnd: 30 }) })).toEqual({ lyrics: 18, chords: 13, heading: 16, chordGap: 12, lineGap: 14, headingGap: 4, sectionEnd: 30 });
  });

  it('persists both sizes together', () => {
    const setItem = vi.fn();
    const value = { lyrics: 16, chords: 20, heading: 14, chordGap: 8, lineGap: 20, headingGap: 10, sectionEnd: 40 };
    saveReaderDisplayPreferences(value, { setItem });
    expect(setItem).toHaveBeenCalledWith(READER_DISPLAY_STORAGE_KEY, JSON.stringify(value));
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
