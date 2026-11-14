export const MIN_BPM = 30;
export const MAX_BPM = 300;
export const DEFAULT_BPM = 100;

/** Returns a whole-number tempo that is safe for the metronome controls. */
export function normalizeBpm(value: number | undefined, fallback = DEFAULT_BPM): number {
  if (!Number.isFinite(value)) return fallback;
  return Math.min(MAX_BPM, Math.max(MIN_BPM, Math.round(value!)));
}

/** Returns a usable supplied song tempo, or undefined when no tempo is available. */
export function songBpm(value: number | undefined): number | undefined {
  return Number.isFinite(value) && value! > 0 ? normalizeBpm(value) : undefined;
}

/** Estimates tempo from recent taps, resetting after a pause. */
export function tapTempo(taps: number[], timestamp: number): { taps: number[]; bpm?: number } {
  const recent = taps.length && timestamp - taps[taps.length - 1] <= 2_000 ? [...taps, timestamp].slice(-9) : [timestamp];
  if (recent.length < 2) return { taps: recent };
  const intervals = recent.slice(1).map((tap, index) => tap - recent[index]);
  const average = intervals.reduce((sum, interval) => sum + interval, 0) / intervals.length;
  return { taps: recent, bpm: normalizeBpm(60_000 / average) };
}
