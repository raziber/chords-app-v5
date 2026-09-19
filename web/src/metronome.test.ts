import { describe, expect, it } from 'vitest';
import { DEFAULT_BPM, normalizeBpm, songBpm, tapTempo } from './tempo';

describe('normalizeBpm', () => {
  it('uses valid tempo and keeps manual values within the playable range', () => {
    expect(normalizeBpm(92.4)).toBe(92);
    expect(normalizeBpm(12)).toBe(30);
    expect(normalizeBpm(500)).toBe(300);
    expect(normalizeBpm(undefined)).toBe(DEFAULT_BPM);
  });
});

describe('songBpm', () => {
  it('keeps a usable original tempo and rejects missing provider values', () => {
    expect(songBpm(92)).toBe(92);
    expect(songBpm(0)).toBeUndefined();
    expect(songBpm(undefined)).toBeUndefined();
  });
});

describe('tapTempo', () => {
  it('estimates BPM from repeated taps and smooths the recent sequence', () => {
    let result = tapTempo([], 1_000);
    result = tapTempo(result.taps, 1_500);
    result = tapTempo(result.taps, 2_010);
    expect(result.bpm).toBe(119);
  });

  it('starts a new sequence after a pause', () => {
    expect(tapTempo([1_000, 1_500], 4_000)).toEqual({ taps: [4_000] });
  });
});
