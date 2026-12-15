/** Browser-side pitch detection and note mapping. The tuner uses standard A4 tuning and always applies the volume gate. */

/**
 * Rejects a quiet frame before pitch choice.
 *
 * The peak is the largest absolute value among every third sample in the first 500.
 * It is scaled by 100. A frame is rejected when that scaled peak is under 0.1, or
 * under 0.3 times a peak that decays by 0.96 on each frame. The first two frames
 * only warm the decaying peak.
 */
export class VolumeGate {
  private baseVolume = -1.99;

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
export type TunerState = 'silence' | 'acquiring' | 'locked' | 'in-tune' | 'unstable';
export type TunerReading = { frequencyHz: number | null; note: string | null; octave: number | null; cents: number | null; confidence: number; state: TunerState };
export type PitchCandidate = { frequencyHz: number; confidence: number; periodicityError: number; spectralSupport: number };

const MIN_FREQUENCY = 55, MAX_FREQUENCY = 1200;
const NOTE_NAMES = ['C', 'C♯', 'D', 'D♯', 'E', 'F', 'F♯', 'G', 'G♯', 'A', 'A♯', 'B'];
const centsBetween = (frequency: number, reference: number) => 1200 * Math.log2(frequency / reference);
const samePitch = (frequency: number, reference: number | null, tolerance = 35) => reference !== null && Math.abs(centsBetween(frequency, reference)) <= tolerance;

export function noteFromMidi(midi: number) {
  return { name: NOTE_NAMES[(midi % 12 + 12) % 12], octave: Math.floor(midi / 12) - 1 };
}

export function mapFrequency(frequency: number, referenceFrequency = 440) {
  if (!Number.isFinite(frequency) || frequency <= 0) return null;
  const midiReal = 69 + 12 * Math.log2(frequency / referenceFrequency), midi = Math.round(midiReal);
  const note = noteFromMidi(midi);
  return { midi, name: note.name, octave: note.octave, cents: (midiReal - midi) * 100 };
}

/** Port of the native tuner's YIN detector, including spectral subharmonic rejection. */
export function detectPitchCandidates(audio: Float32Array, sampleRate: number, maxCandidates = 5): PitchCandidate[] {
  const halfSize = Math.floor(audio.length / 2);
  if (halfSize < 4) return [];
  const yin = new Float32Array(halfSize);
  for (let tau = 0; tau < halfSize; tau++) {
    let sum = 0;
    for (let i = 0; i < halfSize; i++) { const delta = audio[i] - audio[i + tau]; sum += delta * delta; }
    yin[tau] = sum;
  }
  yin[0] = 1;
  let runningSum = 0;
  for (let tau = 1; tau < halfSize; tau++) { runningSum += yin[tau]; yin[tau] = runningSum === 0 ? 1 : yin[tau] * tau / runningSum; }
  const tauMin = Math.max(2, Math.ceil(sampleRate / MAX_FREQUENCY)), tauMax = Math.min(halfSize - 2, Math.floor(sampleRate / MIN_FREQUENCY));
  const spectralSupport = (frequency: number) => {
    const step = 2 * Math.PI * frequency / sampleRate;
    let sinSum = 0, cosSum = 0, energy = 0;
    for (let i = 0; i < audio.length; i++) { const sample = audio[i], phase = step * i; sinSum += sample * Math.sin(phase); cosSum += sample * Math.cos(phase); energy += sample * sample; }
    return energy <= 1e-12 ? 0 : Math.min(1, Math.hypot(sinSum, cosSum) / Math.sqrt(energy * audio.length / 2));
  };
  const candidates: PitchCandidate[] = [];
  for (let tau = tauMin; tau <= tauMax; tau++) {
    const error = yin[tau];
    if (error <= yin[tau - 1] && error < yin[tau + 1] && error < 0.25) {
      const denominator = 2 * (2 * error - yin[tau + 1] - yin[tau - 1]);
      const betterTau = Math.abs(denominator) < 1e-9 ? tau : tau + (yin[tau + 1] - yin[tau - 1]) / denominator;
      const frequencyHz = sampleRate / betterTau;
      candidates.push({ frequencyHz, confidence: 1 - error, periodicityError: error, spectralSupport: spectralSupport(frequencyHz) });
    }
  }
  const distinct = candidates.filter((candidate, index) => candidates.findIndex(other => Math.round(other.frequencyHz * 10) === Math.round(candidate.frequencyHz * 10)) === index);
  const supported = distinct.filter(candidate => candidate.spectralSupport >= 0.22 || !distinct.some(higher => {
    const ratio = higher.frequencyHz / candidate.frequencyHz;
    return higher.frequencyHz > candidate.frequencyHz && higher.spectralSupport >= 0.30 && higher.spectralSupport >= candidate.spectralSupport * 2.5 && higher.confidence >= candidate.confidence - 0.22 && [3, 4].some(multiple => Math.abs(ratio - multiple) <= multiple * 0.04);
  }));
  return supported.sort((a, b) => { const ar = a.periodicityError < 0.10, br = b.periodicityError < 0.10; return ar === br ? b.confidence - a.confidence : ar ? -1 : 1; }).slice(0, maxCandidates);
}

class OneEuroFilter {
  private timestamp: number | null = null; private value: number | null = null; private derivative = 0;
  reset(value: number | null = null, timestamp: number | null = null) { this.value = value; this.timestamp = timestamp; this.derivative = 0; }
  filter(value: number, timestamp: number) {
    if (this.value === null || this.timestamp === null || timestamp <= this.timestamp) { this.reset(value, timestamp); return value; }
    const dt = Math.max(0.001, (timestamp - this.timestamp) / 1000), alpha = (cutoff: number) => 1 / (1 + 1 / (2 * Math.PI * cutoff * dt));
    const derivative = (value - this.value) / dt;
    this.derivative += alpha(3) * (derivative - this.derivative);
    this.value += alpha(0.9 + 0.004 * Math.abs(this.derivative)) * (value - this.value);
    this.timestamp = timestamp; return this.value;
  }
}

/**
 * YIN tuner. A quiet frame is rejected by the volume gate before pitch choice.
 * Rejection uses the 900 ms dropout hold.
 */
export class TunerProcessor {
  private lockedFrequency: number | null = null; private pendingFrequency: number | null = null; private pendingNote = ''; private pendingFrames = 0; private inTuneFrames = 0; private lastReliable = 0;
  private octaveChallengeFrequency: number | null = null; private octaveChallengeFrames = 0;
  private last: TunerReading = this.empty('silence'); private filter = new OneEuroFilter();
  private readonly volumeGate = new VolumeGate();
  constructor(private sampleRate: number, public referenceFrequency = 440) {}
  process(audio: Float32Array, timestamp: number): TunerReading {
    if (!this.volumeGate.measure(audio).accepted) return this.dropout(timestamp, 'silence');
    let energy = 0; for (const sample of audio) energy += sample * sample;
    if (Math.sqrt(energy / audio.length) < 0.004) return this.dropout(timestamp, 'silence');
    const candidates = detectPitchCandidates(audio, this.sampleRate);
    this.updateOctaveChallenge(candidates);
    const corrected = this.chooseCandidate(candidates);
    if (!corrected || corrected.confidence < 0.74) return this.dropout(timestamp, 'acquiring');
    const mapped = mapFrequency(corrected.frequencyHz, this.referenceFrequency); if (!mapped) return this.dropout(timestamp, 'acquiring');
    const key = `${mapped.name}${mapped.octave}`;
    if (this.lockedFrequency === null) { if (!this.updatePending(corrected.frequencyHz, key)) return this.remember({ ...this.empty('acquiring'), confidence: corrected.confidence }); this.filter.reset(mapped.cents, timestamp); }
    else if (Math.abs(centsBetween(corrected.frequencyHz, this.lockedFrequency)) > 80) { if (!this.updatePending(corrected.frequencyHz, key)) return this.freeze('unstable', corrected.confidence * 0.65); this.filter.reset(mapped.cents, timestamp); }
    else this.pendingFrames = 0;
    this.lockedFrequency = corrected.frequencyHz; this.lastReliable = timestamp;
    const cents = Math.max(-50, Math.min(50, this.filter.filter(mapped.cents, timestamp)));
    this.inTuneFrames = Math.abs(cents) <= 5 ? this.inTuneFrames + 1 : 0;
    return this.remember({ frequencyHz: corrected.frequencyHz, note: mapped.name, octave: mapped.octave, cents, confidence: corrected.confidence, state: this.inTuneFrames >= 3 ? 'in-tune' : 'locked' });
  }
  private chooseCandidate(candidates: PitchCandidate[]) {
    let best: (PitchCandidate & { score: number }) | null = null;
    for (const candidate of candidates) for (const [frequencyHz, harmonicScore] of [[candidate.frequencyHz / 2, 0.96], [candidate.frequencyHz, 1], [candidate.frequencyHz * 2, 0.72]] as const) {
      if (frequencyHz < MIN_FREQUENCY || frequencyHz > MAX_FREQUENCY) continue;
      const distance = this.lockedFrequency === null ? 0 : Math.abs(centsBetween(frequencyHz, this.lockedFrequency));
      const confirmedOctaveSwitch = this.octaveChallengeFrames >= 3 && samePitch(frequencyHz, candidate.frequencyHz) && samePitch(candidate.frequencyHz, this.octaveChallengeFrequency);
      const continuity = confirmedOctaveSwitch ? 1.35 : this.lockedFrequency === null ? 1 : distance <= 35 ? 1.35 : distance <= 80 ? 1.1 : distance <= 200 ? 0.82 : distance <= 700 ? 0.55 : 0.35;
      const range = frequencyHz >= 70 && frequencyHz <= 700 ? 1 : 0.88;
      const spectral = samePitch(frequencyHz, candidate.frequencyHz) ? (candidate.spectralSupport >= 0.7 ? 1.12 : candidate.spectralSupport >= 0.35 ? 1 : candidate.spectralSupport >= 0.18 ? 0.88 : 0.7) : candidate.spectralSupport < 0.18 ? 0.7 : 1;
      const scored = { ...candidate, frequencyHz, score: candidate.confidence * harmonicScore * continuity * range * spectral };
      if (!best || scored.score > best.score) best = scored;
    }
    return best;
  }
  private updateOctaveChallenge(candidates: PitchCandidate[]) {
    const best = candidates[0];
    if (this.lockedFrequency === null || !best || best.confidence < 0.82 || Math.abs(Math.abs(centsBetween(best.frequencyHz, this.lockedFrequency)) - 1200) > 90) {
      this.octaveChallengeFrequency = null; this.octaveChallengeFrames = 0; return;
    }
    if (samePitch(best.frequencyHz, this.octaveChallengeFrequency)) this.octaveChallengeFrames++;
    else { this.octaveChallengeFrequency = best.frequencyHz; this.octaveChallengeFrames = 1; }
  }
  private updatePending(frequency: number, note: string) { if (note === this.pendingNote && samePitch(frequency, this.pendingFrequency)) this.pendingFrames++; else { this.pendingFrequency = frequency; this.pendingNote = note; this.pendingFrames = 1; } return this.pendingFrames >= 3; }
  private dropout(timestamp: number, state: 'silence' | 'acquiring') { this.pendingFrames = 0; this.inTuneFrames = 0; this.octaveChallengeFrequency = null; this.octaveChallengeFrames = 0; if (this.lockedFrequency !== null && this.last.frequencyHz !== null && timestamp - this.lastReliable <= 900) return this.freeze('unstable', this.last.confidence * 0.45); this.lockedFrequency = null; this.filter.reset(); return this.remember(this.empty(state)); }
  private freeze(state: TunerState, confidence: number) { return this.remember({ ...this.last, state, confidence: Math.max(0, Math.min(1, confidence)) }); }
  private empty(state: TunerState): TunerReading { return { frequencyHz: null, note: null, octave: null, cents: null, confidence: 0, state }; }
  private remember(reading: TunerReading) { this.last = reading; return reading; }
}
