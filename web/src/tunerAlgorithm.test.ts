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
  it('defaults to balanced and keeps smooth and steady selectable', () => {
    expect(TUNER_ALGORITHMS.map(option => option.id)).toEqual(['balanced', 'smooth', 'steady']);
    expect(TUNER_ALGORITHMS.map(option => option.label)).toEqual(['Balanced', 'Smooth', 'Steady']);
    const storage = memory();
    expect(loadTunerAlgorithm(storage)).toBe('balanced');
    expect(tunerAlgorithmFromChoice(null)).toBe('balanced');
    expect(tunerAlgorithmFromChoice('unknown')).toBe('balanced');

    saveTunerAlgorithm('smooth', storage);
    expect(storage.getItem(TUNER_ALGORITHM_STORAGE_KEY)).toBe('smooth');
    expect(loadTunerAlgorithm(storage)).toBe('smooth');

    saveTunerAlgorithm('steady', storage);
    expect(loadTunerAlgorithm(storage)).toBe('steady');

    saveTunerAlgorithm('balanced', storage);
    expect(loadTunerAlgorithm(storage)).toBe('balanced');
  });

  it('maps a stored standard, autocorrelation, or combined choice onto the new names', () => {
    expect(tunerAlgorithmFromChoice('standard')).toBe('smooth');
    expect(tunerAlgorithmFromChoice('correlation')).toBe('steady');
    expect(tunerAlgorithmFromChoice('combined')).toBe('balanced');
    const storage = memory();
    storage.setItem(TUNER_ALGORITHM_STORAGE_KEY, 'standard');
    expect(loadTunerAlgorithm(storage)).toBe('smooth');
    storage.setItem(TUNER_ALGORITHM_STORAGE_KEY, 'correlation');
    expect(loadTunerAlgorithm(storage)).toBe('steady');
    storage.setItem(TUNER_ALGORITHM_STORAGE_KEY, 'combined');
    expect(loadTunerAlgorithm(storage)).toBe('balanced');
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
