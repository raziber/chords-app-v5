/**
 * Autocorrelation pitch detector for the tuner.
 *
 * Each frame uses at most 4410 samples. A 16-point box filter feeds a lag
 * search from B0 through C7. C7 only bounds the search. A new frequency within
 * 5% of the previous one keeps three quarters of the previous value. The last
 * unanimous frequency is held through disagreement and released after 3 seconds.
 * Quiet frames are rejected by `VolumeGate` before that search.
 */

/**
 * Volume gate used by the autocorrelation detector and the combined tuner.
 *
 * The peak is the largest absolute value among every third sample in the first 500.
 * It is scaled by 100. A frame is rejected when that scaled peak is under 0.1, or
 * under 0.3 times a peak that decays by 0.96 on each frame. The first two frames
 * only warm the decaying peak.
 */
export class VolumeGate {
  private baseVolume = -1.99;

  reset(): void {
    this.baseVolume = -1.99;
  }

  measure(samples: Float32Array): { accepted: boolean; level: number } {
    let peak = 0;
    const volumeEnd = Math.min(samples.length, 500);
    for (let i = 0; i < volumeEnd; i += 3) peak = Math.max(peak, Math.abs(samples[i]));
    const volume = peak * 100;
    this.baseVolume = this.baseVolume > 0
      ? Math.max(volume, this.baseVolume) * 0.96
      : this.baseVolume + 1;
    return {
      accepted: !(volume < 0.1 || volume < 0.3 * this.baseVolume),
      level: Math.min(peak, 1),
    };
  }
}

export const FRAME_SAMPLES = 4410;
const FILTER_WIDTH = 16;
const FIRST_MIDI = 23; // B0
const SENTINEL_MIDI = 96; // C7 bounds the search but is not a display note.
const NOTE_COUNT = SENTINEL_MIDI - FIRST_MIDI + 1;
const HISTORY_SIZE = 7;
const CONFUSION_TTL_MS = 3000;
const LOG_TWO = Math.log(2);

export function midiFrequency(midi: number, a4 = 440): number {
  return a4 * 2 ** ((midi - 69) / 12);
}

export interface PitchReading {
  frequency: number;
  midi: number;
  cents: number;
}

export interface PitchFrame {
  reading: PitchReading | null;
  level: number;
  /** -1 until the first measured pitch, then a decaying 0–1 disagreement level. */
  confusionLevel: number;
}

function searchStride(lag: number): number {
  if (lag > 2080) return 32;
  if (lag > 1040) return 16;
  if (lag > 520) return 8;
  if (lag > 260) return 4;
  return lag > 130 ? 2 : 1;
}

export class PitchDetector {
  private readonly sampleRate: number;
  private readonly noteFrequencies = new Float64Array(NOTE_COUNT);
  private readonly noteLags = new Int32Array(NOTE_COUNT);
  private readonly scores = new Float64Array(NOTE_COUNT);
  private readonly waveform = new Float64Array(FRAME_SAMPLES - 1);
  private readonly history = new Int16Array(HISTORY_SIZE);
  private readonly volumeGate = new VolumeGate();
  private waveformLength = 0;
  private nearbyScore = 0;
  private frequency = 0;
  private lastMajor = 0;
  private lastStableTime = 0;
  private historyCursor = 0;
  private historyCount = 0;
  private confused = true;
  private confusionLevel = -1;

  constructor(sampleRate: number, a4 = 440) {
    this.sampleRate = sampleRate;
    this.setReference(a4);
  }

  setReference(a4: number): void {
    const reference = Math.fround(a4);
    for (let i = 0; i < NOTE_COUNT; i++) {
      const frequency = Math.round(midiFrequency(FIRST_MIDI + i, reference) * 100) / 100;
      this.noteFrequencies[i] = frequency;
      this.noteLags[i] = Math.round(this.sampleRate / frequency);
    }
  }

  reset(): void {
    this.volumeGate.reset();
    this.frequency = 0;
    this.lastMajor = 0;
    this.lastStableTime = 0;
    this.historyCursor = 0;
    this.historyCount = 0;
    this.confused = true;
    this.confusionLevel = -1;
  }

  process(samples: Float32Array): PitchFrame {
    const volume = this.volumeGate.measure(samples);
    const frame: PitchFrame = { reading: null, level: volume.level, confusionLevel: this.confusionLevel };
    if (!volume.accepted) return frame;

    this.waveformLength = Math.min(samples.length, FRAME_SAMPLES) - FILTER_WIDTH + 1;
    this.filter(samples);

    const lag = this.findLag();
    if (lag < 1) return frame;
    const left = this.correlation(lag - 1);
    const right = this.correlation(lag + 1);
    const offset = (right - left) / (2 * (2 * this.nearbyScore - left - right));
    const measured = this.sampleRate / (lag + Math.max(-1, Math.min(1, offset)));

    const frequency = Math.abs(this.frequency - measured) < measured * 0.05
      ? 0.25 * measured + 0.75 * this.frequency
      : measured;
    this.stabilize(frequency);
    frame.confusionLevel = this.confusionLevel;
    if (!Number.isFinite(this.frequency) || this.frequency <= 0) return frame;

    const note = this.closestNote(this.frequency);
    frame.reading = {
      frequency: this.frequency,
      midi: FIRST_MIDI + note,
      cents: 1200 * (Math.log(this.frequency / this.noteFrequencies[note]) / LOG_TWO),
    };
    return frame;
  }

  private filter(samples: Float32Array): void {
    // Averaging pairs at power-of-two spacings is a 16-point box filter.
    let length = this.waveformLength + FILTER_WIDTH - 2;
    for (let i = 0; i < length; i++) {
      this.waveform[i] = (samples[i] + samples[i + 1]) * 0.5;
    }
    for (let spacing = 2; spacing < FILTER_WIDTH; spacing *= 2) {
      length -= spacing;
      for (let i = 0; i < length; i++) {
        this.waveform[i] = (this.waveform[i] + this.waveform[i + spacing]) * 0.5;
      }
    }
  }

  private correlation(lag: number): number {
    const end = this.waveformLength - lag;
    let product = 0;
    for (let i = 0; i < end; i++) product += this.waveform[i] * this.waveform[i + lag];
    return product / end;
  }

  private findLag(): number {
    const last = NOTE_COUNT - 1;
    let bestIndex = 1;
    let bestScore = -Infinity;
    for (let i = 0; i <= last; i++) {
      const score = this.correlation(this.noteLags[i]);
      this.scores[i] = score;
      if (i === 0 || !(score > bestScore)) continue;
      if (i < last) {
        bestIndex = i;
        bestScore = score;
      } else if (bestIndex === i - 1) {
        return 0; // The score is still rising at the upper search boundary.
      }
    }

    // Prefer a higher-frequency local peak if it remains competitive once refined.
    for (let i = last - 1; i > bestIndex; i--) {
      const score = this.scores[i];
      if (score <= this.scores[i - 1] || score <= this.scores[i + 1] || bestScore >= 1.4 * score) continue;
      const lag = this.searchNear(this.noteLags[i]);
      if (bestScore < 1.08 * this.nearbyScore) return lag;
    }
    return this.searchNear(this.noteLags[bestIndex]);
  }

  private searchNear(seed: number): number {
    const stride = searchStride(seed);
    const width = (seed > 33 ? 4 : 2) * stride;
    let bestLag = seed;
    let bestScore = -Infinity;
    for (let lag = seed - width; lag <= seed + width; lag += stride) {
      const score = this.correlation(lag);
      if (!(score > bestScore)) continue;
      bestScore = score;
      bestLag = lag;
    }
    this.nearbyScore = bestScore;
    return bestLag;
  }

  private closestNote(frequency: number): number {
    if (Number.isNaN(frequency)) frequency = 440;
    let closest = 0;
    let distance = Infinity;
    for (let i = 0; i < NOTE_COUNT - 1; i++) {
      const difference = Math.abs(frequency - this.noteFrequencies[i]);
      if (difference >= distance) break;
      closest = i;
      distance = difference;
    }
    return closest;
  }

  private stabilize(frequency: number): void {
    const note = this.closestNote(frequency);
    const cursor = this.historyCursor;
    this.history[cursor] = note;
    this.historyCursor = (cursor + 1) % HISTORY_SIZE;
    this.historyCount = Math.min(HISTORY_SIZE, this.historyCount + 1);

    let major = true;
    let distinct = 1;
    let second = -1;
    for (let ago = 1; ago < this.historyCount; ago++) {
      const prior = this.history[(cursor + HISTORY_SIZE - ago) % HISTORY_SIZE];
      if (prior === note) continue;
      major = false;
      if (ago < 3 && prior !== second) {
        distinct++;
        second = prior;
      }
    }
    if (major) this.lastMajor = frequency;

    // Three disagreements enter the hold; three matching readings clear it.
    const now = Date.now();
    const unstable = this.confused || distinct > 2;
    if (!unstable) this.lastStableTime = now;
    this.confused = unstable && distinct !== 1;
    this.frequency = !this.confused || now > this.lastStableTime + CONFUSION_TTL_MS
      ? frequency
      : this.lastMajor;
    const disagreement = this.confused ? 1 : 0;
    const decay = 0.95;
    this.confusionLevel = this.confusionLevel < 0
      ? disagreement
      : disagreement * (1 - decay) + this.confusionLevel * decay;
  }
}
