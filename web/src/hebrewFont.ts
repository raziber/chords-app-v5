export const HEBREW_FONT_STORAGE_KEY = 'chords.settings.hebrewFont';

export const hebrewFontOptions = [
  { value: 'cousine', label: 'Cousine' },
  { value: 'open-sans', label: 'Open Sans' },
] as const;

export type HebrewFont = typeof hebrewFontOptions[number]['value'];

export function isHebrewFont(value: string | null): value is HebrewFont {
  return hebrewFontOptions.some(option => option.value === value);
}

export function getHebrewFont(storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): HebrewFont {
  const saved = storage?.getItem(HEBREW_FONT_STORAGE_KEY) ?? null;
  return isHebrewFont(saved) ? saved : 'cousine';
}

export function saveHebrewFont(value: HebrewFont, storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage): void {
  storage?.setItem(HEBREW_FONT_STORAGE_KEY, value);
}
