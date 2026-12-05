import { describe, expect, it, vi } from 'vitest';
import { fontScriptForSong, FONT_STORAGE_KEYS, getFontPreferences, isCompatibleFont, saveFontPreference } from './hebrewFont';

describe('song font preferences', () => {
  it('keeps separate defaults and stored choices for Hebrew and English', () => {
    expect(getFontPreferences({ getItem: () => null })).toEqual({ hebrew: 'cousine', latin: 'roboto-mono' });
    expect(getFontPreferences({ getItem: key => key === FONT_STORAGE_KEYS.hebrew ? 'open-sans' : 'inter' })).toEqual({ hebrew: 'open-sans', latin: 'inter' });
  });

  it('rejects fonts that are not offered for a script', () => {
    expect(isCompatibleFont('cousine', 'hebrew')).toBe(true);
    expect(isCompatibleFont('assistant', 'hebrew')).toBe(true);
    expect(isCompatibleFont('assistant', 'latin')).toBe(false);
    expect(isCompatibleFont('cousine', 'latin')).toBe(false);
    expect(getFontPreferences({ getItem: () => 'comic-sans' })).toEqual({ hebrew: 'cousine', latin: 'roboto-mono' });
  });

  it('stores each selected font under its script-specific key', () => {
    const setItem = vi.fn();
    saveFontPreference('latin', 'inter', { setItem });
    expect(setItem).toHaveBeenCalledWith(FONT_STORAGE_KEYS.latin, 'inter');
  });

  it('uses the provider first and text direction for catalog songs', () => {
    expect(fontScriptForSong({ title: 'English title', artist: 'Artist', search_source: 'tab4u' })).toBe('hebrew');
    expect(fontScriptForSong({ title: 'שיר עברי', artist: 'אמן', source_url: 'https://tabs.ultimate-guitar.com/tab/song' })).toBe('latin');
    expect(fontScriptForSong({ title: 'שיר עברי', artist: 'אמן' })).toBe('hebrew');
    expect(fontScriptForSong({ title: 'English title', artist: 'Artist' })).toBe('latin');
  });
});
