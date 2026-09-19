/** Persists reader sizing and maps reflowed song sheets back to the same approximate reading point. */

export type ReaderTextSize = number;
export type ReaderDisplayPreferences = { lyrics: ReaderTextSize; chords: ReaderTextSize };
export type ReaderPositionSnapshot =
  | { kind: 'page'; scrollY: number }
  | { kind: 'sheet'; progress: number };

export const READER_SIZE_RANGE = { min: 12, max: 24, step: 1 } as const;
export const READER_DISPLAY_STORAGE_KEY = 'chords.settings.readerDisplay';
export const DEFAULT_READER_DISPLAY_PREFERENCES: ReaderDisplayPreferences = { lyrics: 15, chords: 15 };

function validSize(value: unknown): value is ReaderTextSize {
  return typeof value === 'number'
    && Number.isFinite(value)
    && value >= READER_SIZE_RANGE.min
    && value <= READER_SIZE_RANGE.max
    && value % READER_SIZE_RANGE.step === 0;
}

export function getReaderDisplayPreferences(
  storage: Pick<Storage, 'getItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage,
): ReaderDisplayPreferences {
  try {
    const saved = JSON.parse(storage?.getItem(READER_DISPLAY_STORAGE_KEY) ?? 'null') as Partial<ReaderDisplayPreferences> | null;
    return {
      lyrics: validSize(saved?.lyrics) ? saved.lyrics : DEFAULT_READER_DISPLAY_PREFERENCES.lyrics,
      chords: validSize(saved?.chords) ? saved.chords : DEFAULT_READER_DISPLAY_PREFERENCES.chords,
    };
  } catch {
    return { ...DEFAULT_READER_DISPLAY_PREFERENCES };
  }
}

export function saveReaderDisplayPreferences(
  value: ReaderDisplayPreferences,
  storage: Pick<Storage, 'setItem'> | undefined = typeof localStorage === 'undefined' ? undefined : localStorage,
): void {
  if (validSize(value.lyrics) && validSize(value.chords)) {
    storage?.setItem(READER_DISPLAY_STORAGE_KEY, JSON.stringify(value));
  }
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
