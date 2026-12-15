/**
 * Device-local choice among Standard, Autocorrelation, and Combined.
 * The choice stays in this browser. Audio for every detector stays in the page.
 *
 * Combined keeps Standard's filters, overlapping windows, smoothing, and dropout
 * hold, and rejects quiet frames with the autocorrelation volume gate.
 */

import type { PitchFrame } from './pitchDetector';
import { noteFromMidi, type TunerReading } from './tuner';

export const TUNER_ALGORITHMS = [
  { id: 'standard', label: 'Standard' },
  { id: 'correlation', label: 'Autocorrelation' },
  { id: 'combined', label: 'Combined' },
] as const;

export type TunerAlgorithmId = typeof TUNER_ALGORITHMS[number]['id'];

export const TUNER_ALGORITHM_STORAGE_KEY = 'chords.tuner.algorithm';

const defaultStorage = () => typeof localStorage === 'undefined' ? undefined : localStorage;

export function tunerAlgorithmFromChoice(value: string | null | undefined): TunerAlgorithmId {
  if (value === 'correlation' || value === 'combined') return value;
  return 'standard';
}

export function loadTunerAlgorithm(storage: Pick<Storage, 'getItem'> | undefined = defaultStorage()): TunerAlgorithmId {
  try { return tunerAlgorithmFromChoice(storage?.getItem(TUNER_ALGORITHM_STORAGE_KEY)); }
  catch { return 'standard'; }
}

export function saveTunerAlgorithm(algorithm: TunerAlgorithmId, storage: Pick<Storage, 'setItem'> | undefined = defaultStorage()): void {
  try { storage?.setItem(TUNER_ALGORITHM_STORAGE_KEY, algorithm); }
  catch { /* The choice still applies for this visit. */ }
}

/** Maps one autocorrelation frame onto the shared tuner meter. */
export function readingFromPitchFrame(frame: PitchFrame): TunerReading {
  const reading = frame.reading;
  if (!reading || !Number.isFinite(reading.frequency) || reading.frequency <= 0) {
    return { frequencyHz: null, note: null, octave: null, cents: null, confidence: 0, state: frame.level < 0.001 ? 'silence' : 'acquiring' };
  }
  const note = noteFromMidi(reading.midi);
  const confused = frame.confusionLevel > 0.65;
  const confidence = frame.confusionLevel < 0 ? 1 : Math.max(0, Math.min(1, 1 - frame.confusionLevel));
  return {
    frequencyHz: reading.frequency,
    note: note.name,
    octave: note.octave,
    cents: Math.max(-50, Math.min(50, reading.cents)),
    confidence,
    state: confused ? 'unstable' : Math.abs(reading.cents) <= 5 ? 'in-tune' : 'locked',
  };
}
