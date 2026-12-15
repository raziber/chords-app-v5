import { describe, expect, it } from 'vitest';
import { PitchDetector } from './pitchDetector';
import { loadTunerAlgorithm, readingFromPitchFrame, saveTunerAlgorithm, TUNER_ALGORITHM_STORAGE_KEY, TUNER_ALGORITHMS, tunerAlgorithmFromChoice } from './tunerAlgorithm';

const memory = () => {
  const values = new Map<string, string>();
  return {
    getItem: (key: string) => values.get(key) ?? null,
    setItem: (key: string, value: string) => { values.set(key, value); },
  };
};

const tone = (frequency: number) => Float32Array.from({ length: 4410 }, (_, i) => 0.6 * Math.sin(2 * Math.PI * frequency * i / 48000));

describe('tuner algorithm choice', () => {
  it('offers combined and keeps standard and autocorrelation selectable', () => {
    expect(TUNER_ALGORITHMS.map(option => option.id)).toEqual(['standard', 'correlation', 'combined']);
    expect(TUNER_ALGORITHMS.map(option => option.label)).toEqual(['Standard', 'Autocorrelation', 'Combined']);
    const storage = memory();
    expect(loadTunerAlgorithm(storage)).toBe('standard');
    expect(tunerAlgorithmFromChoice('unknown')).toBe('standard');

    saveTunerAlgorithm('combined', storage);
    expect(storage.getItem(TUNER_ALGORITHM_STORAGE_KEY)).toBe('combined');
    expect(loadTunerAlgorithm(storage)).toBe('combined');

    saveTunerAlgorithm('correlation', storage);
    expect(loadTunerAlgorithm(storage)).toBe('correlation');

    saveTunerAlgorithm('standard', storage);
    expect(loadTunerAlgorithm(storage)).toBe('standard');
  });

  it('maps an autocorrelation frame onto the meter and leaves silence empty', () => {
    const frame = new PitchDetector(48000).process(tone(440));
    expect(readingFromPitchFrame(frame)).toMatchObject({ note: 'A', octave: 4, state: 'in-tune' });
    expect(Math.abs(readingFromPitchFrame(frame).cents ?? 0)).toBeLessThanOrEqual(5);
    expect(readingFromPitchFrame({ reading: null, level: 0, confusionLevel: -1 })).toMatchObject({ note: null, cents: null, state: 'silence' });
    expect(readingFromPitchFrame({ reading: null, level: 0.02, confusionLevel: -1 }).state).toBe('acquiring');
    expect(readingFromPitchFrame({ ...frame, confusionLevel: 0.7 }).state).toBe('unstable');
  });
});
