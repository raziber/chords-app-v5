export const RECOMMENDATION_PREFERENCE_KEY = 'chords.settings.recommendationDiscovery';
export const DEFAULT_RECOMMENDATION_DISCOVERY = 50;

type StorageReader = Pick<Storage, 'getItem'>;
type StorageWriter = Pick<Storage, 'setItem'>;
const defaultStorage = () => typeof localStorage === 'undefined' ? undefined : localStorage;

/** Loads the user's familiar-to-discovery balance from browser storage. */
export function loadRecommendationDiscovery(storage: StorageReader | undefined = defaultStorage()): number {
  try {
    const stored = storage?.getItem(RECOMMENDATION_PREFERENCE_KEY);
    if (stored == null || stored.trim() === '') return DEFAULT_RECOMMENDATION_DISCOVERY;
    const value = Number(stored);
    return Number.isInteger(value) && value >= 0 && value <= 100 ? value : DEFAULT_RECOMMENDATION_DISCOVERY;
  } catch {
    return DEFAULT_RECOMMENDATION_DISCOVERY;
  }
}

/** Stores a valid 0–100 recommendation balance for demo use and initial account state. */
export function saveRecommendationDiscovery(value: number, storage: StorageWriter | undefined = defaultStorage()): void {
  if (Number.isInteger(value) && value >= 0 && value <= 100) storage?.setItem(RECOMMENDATION_PREFERENCE_KEY, String(value));
}
