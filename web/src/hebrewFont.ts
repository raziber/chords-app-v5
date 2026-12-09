import type { Song } from './types';

export type FontScript = 'hebrew' | 'latin';
export type SongFont = 'cousine' | 'assistant' | 'open-sans' | 'roboto-mono' | 'inter';
export type FontPreferences = { hebrew: SongFont; latin: SongFont; heading: Record<FontScript, SongFont> };
export type StoredFontPreferences = { hebrew?: string | null; latin?: string | null; headingHebrew?: string | null; headingLatin?: string | null };

export const songFontFamily: Record<SongFont, string> = {
  cousine: "'Cousine', monospace",
  assistant: "'Assistant', Arial, sans-serif",
  'open-sans': "'Open Sans', Arial, sans-serif",
  'roboto-mono': "'Roboto Mono', monospace",
  inter: "'Inter', Arial, sans-serif",
};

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

export const FONT_STORAGE_KEYS = {
  hebrew: 'chords.settings.hebrewFont',
  latin: 'chords.settings.englishFont',
  headingHebrew: 'chords.settings.headingHebrewFont',
  headingLatin: 'chords.settings.headingLatinFont',
} as const;

const defaults: FontPreferences = { hebrew: 'assistant', latin: 'inter', heading: { hebrew: 'assistant', latin: 'inter' } };

/**
 * The font whose columns the chart was written in.
 * Ultimate Guitar charts are monospace. Tab4U charts are Cousine.
 * Display fonts project these columns; they do not reinterpret them.
 */
export function sourceFontForSong(song: Pick<Song, 'search_source' | 'source_url' | 'source_attributions' | 'source_font' | 'title' | 'artist' | 'sections'>): SongFont {
  const recorded = song.source_font ?? null;
  if (isCompatibleFont(recorded, 'hebrew') || isCompatibleFont(recorded, 'latin')) return recorded as SongFont;
  const host = sourceHost(song.source_url);
  if (host === 'www.tab4u.com' || song.search_source === 'tab4u') return 'cousine';
  if (host === 'ultimate-guitar.com' || host.endsWith('.ultimate-guitar.com') || song.search_source === 'ultimate-guitar') return 'roboto-mono';
  if (song.source_attributions?.includes('tab4u')) return 'cousine';
  if (song.source_attributions?.includes('ultimate-guitar')) return 'roboto-mono';
  return fontScriptForSong(song) === 'hebrew' ? 'cousine' : 'roboto-mono';
}

export function isCompatibleFont(value: string | null, script: FontScript): value is SongFont {
  return fontOptions[script].some(option => option.value === value);
}

/** Accepts local storage and account preferences. Missing heading fonts use the script default. */
export function fontPreferencesFrom(value: StoredFontPreferences | null | undefined): FontPreferences {
  return {
    hebrew: compatiblePreference(value?.hebrew ?? null, 'hebrew'),
    latin: compatiblePreference(value?.latin ?? null, 'latin'),
    heading: {
      hebrew: compatiblePreference(value?.headingHebrew ?? null, 'hebrew'),
      latin: compatiblePreference(value?.headingLatin ?? null, 'latin'),
    },
  };
}

export function getFontPreferences(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): FontPreferences {
  return fontPreferencesFrom({
    hebrew: storage?.getItem(FONT_STORAGE_KEYS.hebrew),
    latin: storage?.getItem(FONT_STORAGE_KEYS.latin),
    headingHebrew: storage?.getItem(FONT_STORAGE_KEYS.headingHebrew),
    headingLatin: storage?.getItem(FONT_STORAGE_KEYS.headingLatin),
  });
}

export function saveFontPreference(script: FontScript, value: SongFont, storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): void {
  if (isCompatibleFont(value, script)) storage?.setItem(FONT_STORAGE_KEYS[script], value);
}

export function saveHeadingFont(script: FontScript, value: SongFont, storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): void {
  if (!isCompatibleFont(value, script)) return;
  storage?.setItem(script === 'hebrew' ? FONT_STORAGE_KEYS.headingHebrew : FONT_STORAGE_KEYS.headingLatin, value);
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
