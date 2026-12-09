/** Persists reader sizing and maps reflowed song sheets back to the same approximate reading point. */

export type ReaderTextSize = number;
export type ReaderSpacing = 'chordGap' | 'lineGap' | 'headingGap' | 'sectionEnd';
export type ReaderDisplayPreferences = { lyrics: ReaderTextSize; chords: ReaderTextSize; heading: number; chordGap: number; lineGap: number; headingGap: number; sectionEnd: number };
export type ReaderPositionSnapshot =
  | { kind: 'page'; scrollY: number }
  | { kind: 'sheet'; progress: number };

export const READER_SIZE_RANGE = { min: 12, max: 24, step: 1 } as const;
export const READER_HEADING_RANGE = { min: 10, max: 32, step: 1 } as const;
/** Pixel gaps shared by Hebrew and English sheets. Font metrics do not change these distances. */
export const READER_SPACING_RANGES = {
  chordGap: { min: 0, max: 32, step: 1, label: 'Chords to lyrics' },
  lineGap: { min: 0, max: 48, step: 1, label: 'Between lines' },
  headingGap: { min: 0, max: 48, step: 1, label: 'Below headings' },
  sectionEnd: { min: 0, max: 72, step: 1, label: 'After sections' },
} as const;
export const READER_DISPLAY_STORAGE_KEY = 'chords.settings.readerDisplay';
export const DEFAULT_READER_DISPLAY_PREFERENCES: ReaderDisplayPreferences = { lyrics: 15, chords: 15, heading: 12, chordGap: 6, lineGap: 14, headingGap: 12, sectionEnd: 26 };

function validSize(value: unknown): value is ReaderTextSize {
  return typeof value === 'number'
    && Number.isFinite(value)
    && value >= READER_SIZE_RANGE.min
    && value <= READER_SIZE_RANGE.max
    && value % READER_SIZE_RANGE.step === 0;
}

function validSpacing(kind: ReaderSpacing, value: unknown): value is number {
  const range = READER_SPACING_RANGES[kind];
  return typeof value === 'number' && Number.isInteger(value) && value >= range.min && value <= range.max;
}

function validHeading(value: unknown): value is number {
  return typeof value === 'number' && Number.isInteger(value) && value >= READER_HEADING_RANGE.min && value <= READER_HEADING_RANGE.max;
}

/** Fills missing or invalid sizes and gaps from the shared defaults. */
export function readerDisplayPreferencesFrom(value: Partial<ReaderDisplayPreferences> | null | undefined): ReaderDisplayPreferences {
  return {
    lyrics: validSize(value?.lyrics) ? value.lyrics : DEFAULT_READER_DISPLAY_PREFERENCES.lyrics,
    chords: validSize(value?.chords) ? value.chords : DEFAULT_READER_DISPLAY_PREFERENCES.chords,
    heading: validHeading(value?.heading) ? value.heading : DEFAULT_READER_DISPLAY_PREFERENCES.heading,
    chordGap: validSpacing('chordGap', value?.chordGap) ? value.chordGap : DEFAULT_READER_DISPLAY_PREFERENCES.chordGap,
    lineGap: validSpacing('lineGap', value?.lineGap) ? value.lineGap : DEFAULT_READER_DISPLAY_PREFERENCES.lineGap,
    headingGap: validSpacing('headingGap', value?.headingGap) ? value.headingGap : DEFAULT_READER_DISPLAY_PREFERENCES.headingGap,
    sectionEnd: validSpacing('sectionEnd', value?.sectionEnd) ? value.sectionEnd : DEFAULT_READER_DISPLAY_PREFERENCES.sectionEnd,
  };
}

export function getReaderDisplayPreferences(
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage,
): ReaderDisplayPreferences {
  try {
    return readerDisplayPreferencesFrom(JSON.parse(storage?.getItem(READER_DISPLAY_STORAGE_KEY) ?? 'null') as Partial<ReaderDisplayPreferences> | null);
  } catch {
    return { ...DEFAULT_READER_DISPLAY_PREFERENCES };
  }
}

export function saveReaderDisplayPreferences(
  value: ReaderDisplayPreferences,
  storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage,
): void {
  const normalized = readerDisplayPreferencesFrom(value);
  const unchanged = (['lyrics', 'chords', 'heading', 'chordGap', 'lineGap', 'headingGap', 'sectionEnd'] as const).every(key => normalized[key] === value[key]);
  if (unchanged) storage?.setItem(READER_DISPLAY_STORAGE_KEY, JSON.stringify(value));
}

type ReaderGeometry = { scrollY: number; viewportHeight: number; sheetTop: number; sheetHeight: number };

/** Captures a stable point near the upper third of the viewport before reader content reflows. */
export function captureReaderPosition({ scrollY, viewportHeight, sheetTop, sheetHeight }: ReaderGeometry): ReaderPositionSnapshot {
  const viewportAnchor = scrollY + viewportHeight * 0.35;
  if (viewportAnchor < sheetTop || sheetHeight <= 0) return { kind: 'page', scrollY };
  return { kind: 'sheet', progress: Math.min(1, Math.max(0, (viewportAnchor - sheetTop) / sheetHeight)) };
}

export function restoredReaderScrollY(
  snapshot: ReaderPositionSnapshot,
  geometry: Omit<ReaderGeometry, 'scrollY'>,
): number {
  if (snapshot.kind === 'page') return snapshot.scrollY;
  return Math.max(0, geometry.sheetTop + snapshot.progress * geometry.sheetHeight - geometry.viewportHeight * 0.35);
}
