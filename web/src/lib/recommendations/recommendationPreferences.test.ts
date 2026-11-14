import { describe, expect, it } from 'vitest';
import { DEFAULT_RECOMMENDATION_DISCOVERY, loadRecommendationDiscovery, RECOMMENDATION_PREFERENCE_KEY, saveRecommendationDiscovery } from './recommendationPreferences';

describe('recommendation preference', () => {
  it('loads, saves, and validates the familiar-to-discovery balance', () => {
    const values = new Map<string, string>();
    const storage = { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value) };
    expect(loadRecommendationDiscovery(storage)).toBe(DEFAULT_RECOMMENDATION_DISCOVERY);
    saveRecommendationDiscovery(80, storage);
    expect(values.get(RECOMMENDATION_PREFERENCE_KEY)).toBe('80');
    expect(loadRecommendationDiscovery(storage)).toBe(80);
    saveRecommendationDiscovery(101, storage);
    expect(loadRecommendationDiscovery(storage)).toBe(80);
    values.set(RECOMMENDATION_PREFERENCE_KEY, 'not-a-number');
    expect(loadRecommendationDiscovery(storage)).toBe(DEFAULT_RECOMMENDATION_DISCOVERY);
  });
});
