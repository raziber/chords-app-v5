import type { Song } from './types';

export type FontScript = 'hebrew' | 'latin';
export type SongFont = 'cousine' | 'assistant' | 'open-sans' | 'roboto-mono' | 'inter';
export type FontPreferences = Record<FontScript, SongFont>;

export const fontOptions: Record<FontScript, { value: SongFont; label: string }[]> = {
  hebrew: [
    { value: 'cousine', label: 'Cousine' },
    { value: 'assistant', label: 'Assistant' },
    { value: 'open-sans', label: 'Open Sans' },
  ],
  latin: [
    { value: 'roboto-mono', label: 'Roboto Mono' },
    { value: 'inter', label: 'Inter' },
  ],
};

export const FONT_STORAGE_KEYS: Record<FontScript, string> = {
  hebrew: 'chords.settings.hebrewFont',
  latin: 'chords.settings.englishFont',
};

const defaults: FontPreferences = { hebrew: 'cousine', latin: 'roboto-mono' };

export function isCompatibleFont(value: string | null, script: FontScript): value is SongFont {
  return fontOptions[script].some(option => option.value === value);
}

export function getFontPreferences(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): FontPreferences {
  return {
    hebrew: compatiblePreference(storage?.getItem(FONT_STORAGE_KEYS.hebrew) ?? null, 'hebrew'),
    latin: compatiblePreference(storage?.getItem(FONT_STORAGE_KEYS.latin) ?? null, 'latin'),
  };
}

export function saveFontPreference(script: FontScript, value: SongFont, storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): void {
  if (isCompatibleFont(value, script)) storage?.setItem(FONT_STORAGE_KEYS[script], value);
}

export function fontScriptForSong(song: Pick<Song, 'search_source' | 'source_url' | 'title' | 'artist' | 'sections'>): FontScript {
  if (song.search_source === 'tab4u' || sourceHost(song.source_url) === 'www.tab4u.com') return 'hebrew';
  const host = sourceHost(song.source_url);
  if (song.search_source === 'ultimate-guitar' || host === 'ultimate-guitar.com' || host.endsWith('.ultimate-guitar.com')) return 'latin';
  const text = [song.title, song.artist, ...(song.sections ?? []).flatMap(section => section.lines.map(line => line.text ?? ''))].join(' ');
  const hebrew = text.match(/[\u0590-\u05ff]/g)?.length ?? 0;
  const latin = text.match(/[a-z]/gi)?.length ?? 0;
  return hebrew > latin ? 'hebrew' : 'latin';
}

function compatiblePreference(value: string | null, script: FontScript): SongFont {
  return isCompatibleFont(value, script) ? value : defaults[script];
}

function sourceHost(value?: string): string {
  try { return value ? new URL(value).hostname.toLowerCase() : ''; } catch { return ''; }
}
