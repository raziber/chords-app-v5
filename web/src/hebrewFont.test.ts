import { describe, expect, it, vi } from 'vitest';
import { getHebrewFont, HEBREW_FONT_STORAGE_KEY, isHebrewFont, saveHebrewFont } from './hebrewFont';

describe('Hebrew font preference', () => {
  it('defaults to Cousine when no valid preference is stored', () => {
    expect(getHebrewFont({ getItem: () => null })).toBe('cousine');
    expect(getHebrewFont({ getItem: () => 'comic-sans' })).toBe('cousine');
  });

  it('recognizes and restores supported fonts', () => {
    expect(isHebrewFont('cousine')).toBe(true);
    expect(isHebrewFont('open-sans')).toBe(true);
    expect(getHebrewFont({ getItem: () => 'open-sans' })).toBe('open-sans');
  });

  it('stores the selected font locally', () => {
    const setItem = vi.fn();
    saveHebrewFont('open-sans', { setItem });
    expect(setItem).toHaveBeenCalledWith(HEBREW_FONT_STORAGE_KEY, 'open-sans');
  });
});
