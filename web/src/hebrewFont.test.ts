import { describe, expect, it, vi } from 'vitest';
import { fontPreferencesFrom, fontScriptForSong, FONT_STORAGE_KEYS, getFontPreferences, isCompatibleFont, saveFontPreference, saveHeadingFont, sourceFontForSong } from './hebrewFont';

describe('song font preferences', () => {
  it('keeps separate defaults and stored choices for Hebrew and English', () => {
    expect(getFontPreferences({ getItem: () => null })).toEqual({ hebrew: 'assistant', latin: 'inter', heading: { hebrew: 'assistant', latin: 'inter' } });
    expect(getFontPreferences({ getItem: key => key === FONT_STORAGE_KEYS.hebrew ? 'open-sans' : key === FONT_STORAGE_KEYS.headingHebrew ? 'cousine' : 'inter' })).toEqual({ hebrew: 'open-sans', latin: 'inter', heading: { hebrew: 'cousine', latin: 'inter' } });
    expect(fontPreferencesFrom({ hebrew: 'assistant', latin: 'roboto-mono' })).toEqual({ hebrew: 'assistant', latin: 'roboto-mono', heading: { hebrew: 'assistant', latin: 'inter' } });
  });

  it('rejects fonts that are not offered for a script', () => {
    expect(isCompatibleFont('cousine', 'hebrew')).toBe(true);
    expect(isCompatibleFont('assistant', 'hebrew')).toBe(true);
    expect(isCompatibleFont('assistant', 'latin')).toBe(false);
    expect(isCompatibleFont('cousine', 'latin')).toBe(false);
    expect(getFontPreferences({ getItem: () => 'comic-sans' })).toEqual({ hebrew: 'assistant', latin: 'inter', heading: { hebrew: 'assistant', latin: 'inter' } });
  });

  it('stores each selected font under its script-specific key', () => {
    const setItem = vi.fn();
    saveFontPreference('latin', 'inter', { setItem });
    saveHeadingFont('hebrew', 'open-sans', { setItem });
    expect(setItem).toHaveBeenCalledWith(FONT_STORAGE_KEYS.latin, 'inter');
    expect(setItem).toHaveBeenCalledWith(FONT_STORAGE_KEYS.headingHebrew, 'open-sans');
  });

  it('uses the provider first and text direction for catalog songs', () => {
    expect(fontScriptForSong({ title: 'English title', artist: 'Artist', search_source: 'tab4u' })).toBe('hebrew');
    expect(fontScriptForSong({ title: 'שיר עברי', artist: 'אמן', source_url: 'https://tabs.ultimate-guitar.com/tab/song' })).toBe('latin');
    expect(fontScriptForSong({ title: 'שיר עברי', artist: 'אמן' })).toBe('hebrew');
    expect(fontScriptForSong({ title: 'English title', artist: 'Artist' })).toBe('latin');
  });

  it('keeps chord columns in the chart font the song arrived with', () => {
    expect(sourceFontForSong({ title: 'Song', artist: 'Artist', search_source: 'tab4u' })).toBe('cousine');
    expect(sourceFontForSong({ title: 'שיר', artist: 'אמן', search_source: 'ultimate-guitar' })).toBe('roboto-mono');
    expect(sourceFontForSong({ title: 'Song', artist: 'Artist', source_url: 'https://www.tab4u.com/tabs/songs/1_song.html', search_source: 'catalog' })).toBe('cousine');
    expect(sourceFontForSong({ title: 'Song', artist: 'Artist', source_font: 'cousine', search_source: 'ultimate-guitar' })).toBe('cousine');
  });
});
