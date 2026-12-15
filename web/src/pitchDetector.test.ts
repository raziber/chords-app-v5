import { describe, expect, it, vi } from 'vitest';
import { midiFrequency, PitchDetector, VolumeGate } from './pitchDetector';

function tone(sampleRate: number, frequency: number, partials = [0.6], phaseOffset = 0) {
  return Float32Array.from({ length: 4410 }, (_, i) => {
    const phase = 2 * Math.PI * frequency * i / sampleRate + phaseOffset;
    return partials.reduce((sample, amplitude, index) => sample + amplitude * Math.sin((index + 1) * phase), 0);
  });
}

function played(detector: PitchDetector, samples: Float32Array) {
  const { reading } = detector.process(samples);
  expect(reading, 'expected a pitch reading').not.toBeNull();
  return reading!;
}

function near(actual: number, expected: number, tolerance: number) {
  expect(Math.abs(actual - expected)).toBeLessThanOrEqual(tolerance);
}

describe('volume gate', () => {
  it('rejects a quiet frame', () => {
    const quiet = new Float32Array(500).fill(0.0004);
    const measured = new VolumeGate().measure(quiet);
    expect(measured.accepted).toBe(false);
    expect(measured.level).toBeLessThan(0.001);
  });
});

describe('autocorrelation pitch detector', () => {
  for (const sampleRate of [44100, 48000]) {
    it(`detects the six standard guitar strings at ${sampleRate} Hz`, () => {
      for (const [midi, hz] of [[40, 82.4069], [45, 110], [50, 146.8324], [55, 195.9977], [59, 246.9417], [64, 329.6276]] as const) {
        const reading = played(new PitchDetector(sampleRate), tone(sampleRate, hz));
        expect(reading.midi).toBe(midi);
        near(reading.cents, 0, 15);
      }
    });

    it(`measures flat and sharp pitch without snapping to the note at ${sampleRate} Hz`, () => {
      for (const cents of [-26, 31]) {
        const hz = 329.6276 * 2 ** (cents / 1200);
        const reading = played(new PitchDetector(sampleRate), tone(sampleRate, hz));
        expect(reading.midi).toBe(64);
        near(reading.cents, cents, 5);
      }
    });

    it(`prefers the shorter near-tied lag without forcing all harmonic sounds up an octave at ${sampleRate} Hz`, () => {
      const detector = new PitchDetector(sampleRate);
      const complex = played(detector, tone(sampleRate, 110, [0.36, 0.5, 0.16, 0.1]));
      expect(complex.midi).toBe(45);
      near(complex.cents, 0, 15);

      detector.reset();
      const faint = played(detector, tone(sampleRate, 110, [0.105, 0.75]));
      expect(faint.midi).toBe(57);
      near(faint.cents, 0, 10);
    });
  }

  it('rejects a transient whose correlation keeps rising from B6 to the C7 boundary', () => {
    const sampleRate = 48000;
    const transient = (period: number) => Float32Array.from({ length: 4410 }, (_, i) =>
      0.6 * Math.exp(-i / 40) * Math.sin(2 * Math.PI * i / period));
    expect(played(new PitchDetector(sampleRate), transient(24.6)).midi).toBe(95);
    const outOfRange = new PitchDetector(sampleRate).process(transient(23));
    expect(outOfRange.level).toBeGreaterThan(0.1);
    expect(outOfRange.reading).toBeNull();
  });

  it('changes the A4 reference without changing the pitch being measured', () => {
    const detector = new PitchDetector(48000);
    const samples = tone(48000, 442);
    expect(midiFrequency(69, 442)).toBe(442);
    const before = played(detector, samples);
    expect(before.midi).toBe(69);
    near(before.cents, 7.85, 2);

    detector.setReference(442);
    const after = played(detector, samples);
    expect(after.midi).toBe(69);
    near(after.cents, 0, 2);
    near(after.frequency, before.frequency, 0.2);
  });

  it('silence and sub-threshold noise yield no reading, and the volume gate decays', () => {
    const detector = new PitchDetector(48000);
    const silence = new Float32Array(4410);
    expect(detector.process(silence)).toEqual({ reading: null, level: 0, confusionLevel: -1 });

    let seed = 42;
    const noise = Float32Array.from(silence, () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return 0.0008 * (2 * seed / 2 ** 32 - 1);
    });
    const quiet = detector.process(noise);
    expect(quiet.reading).toBeNull();
    expect(quiet.level).toBeGreaterThan(0);
    expect(quiet.level).toBeLessThan(0.001);

    const loud = tone(48000, 220, [0.5]);
    const soft = tone(48000, 220, [0.02]);
    expect(played(detector, loud).midi).toBe(57);
    expect(detector.process(soft).reading).toBeNull();
    for (let i = 0; i < 64; i++) expect(detector.process(silence).reading).toBeNull();
    expect(played(detector, soft).midi).toBe(57);

    played(detector, loud);
    detector.reset();
    expect(played(detector, soft).midi).toBe(57);
  });

  it('opens exactly at the absolute and adaptive volume boundaries', () => {
    const sampleRate = 48000;
    const a = (peak: number) => tone(sampleRate, 220, [peak], Math.PI / 2);

    const absoluteAbove = Math.fround(0.001);
    expect(new PitchDetector(sampleRate).process(a(absoluteAbove - 2 ** -33)).reading).toBeNull();
    expect(played(new PitchDetector(sampleRate), a(absoluteAbove)).midi).toBe(57);

    const loud = a(0.5);
    const warmedDetector = () => {
      const detector = new PitchDetector(sampleRate);
      for (let i = 0; i < 3; i++) played(detector, loud);
      return detector;
    };
    const adaptiveThreshold = 0.3 * (0.5 * 0.96 * 0.96);
    const rounded = Math.fround(adaptiveThreshold);
    const adaptiveBelow = rounded < adaptiveThreshold ? rounded : rounded - 2 ** -26;
    expect(warmedDetector().process(a(adaptiveBelow)).reading).toBeNull();
    expect(played(warmedDetector(), a(adaptiveBelow + 2 ** -26)).midi).toBe(57);
  });

  it('does not display a frequency for a flat correlation plateau', () => {
    const detector = new PitchDetector(48000);
    expect(detector.process(new Float32Array(4410).fill(0.5)).reading).toBeNull();
    expect(played(detector, tone(48000, 440)).midi).toBe(69);
  });

  it('smooths a nearby pitch change by retaining three quarters of the prior frequency', () => {
    const sampleRate = 48000;
    const detector = new PitchDetector(sampleRate);
    const changed = tone(sampleRate, 335);
    const prior = played(detector, tone(sampleRate, 330));
    const measured = played(new PitchDetector(sampleRate), changed);
    const blended = played(detector, changed);
    expect(blended.midi).toBe(64);
    near(blended.frequency, 0.75 * prior.frequency + 0.25 * measured.frequency, 0.01);
  });

  it('holds the last unanimous pitch through three different notes, then accepts a repeated new note', () => {
    const sampleRate = 48000;
    const detector = new PitchDetector(sampleRate);
    const frames = [45, 50, 55, 59].map(midi => tone(sampleRate, midiFrequency(midi)));
    for (let i = 0; i < 7; i++) expect(played(detector, frames[0]).midi).toBe(45);
    for (let i = 0; i < 3; i++) expect(played(detector, frames[1]).midi).toBe(50);
    expect(played(detector, frames[2]).midi).toBe(55);
    const latched = detector.process(frames[3]);
    expect(latched.reading?.midi).toBe(45);
    near(latched.confusionLevel, 0.05, 1e-12);
    const held = detector.process(frames[3]);
    expect(held.reading?.midi).toBe(45);
    near(held.confusionLevel, 0.0975, 1e-12);
    const released = detector.process(frames[3]);
    expect(released.reading?.midi).toBe(59);
    near(released.confusionLevel, 0.092625, 1e-12);
  });

  it('stops holding an older pitch after three seconds of disagreement', () => {
    vi.useFakeTimers();
    try {
      vi.setSystemTime(10_000);
      const sampleRate = 48000;
      const detector = new PitchDetector(sampleRate);
      const frames = [45, 50, 55, 59].map(midi => tone(sampleRate, midiFrequency(midi)));
      expect(played(detector, frames[0]).midi).toBe(45);
      expect(played(detector, frames[1]).midi).toBe(50);
      expect(played(detector, frames[2]).midi).toBe(45);
      vi.setSystemTime(13_000);
      expect(played(detector, frames[3]).midi).toBe(45);
      vi.setSystemTime(13_001);
      expect(played(detector, frames[1]).midi).toBe(50);
    } finally {
      vi.useRealTimers();
    }
  });
});
