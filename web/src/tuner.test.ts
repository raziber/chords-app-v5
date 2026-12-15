import { describe, expect, it } from 'vitest';
import { detectPitchCandidates, mapFrequency, TunerProcessor } from './tuner';

const sine = (rate: number, size: number, frequency: number, amplitude = 0.8) => Float32Array.from({ length: size }, (_, i) => amplitude * Math.sin(2 * Math.PI * frequency * i / rate));

describe('native-style tuner pipeline', () => {
  it('maps concert A with fractional cents', () => {
    expect(mapFrequency(440)).toMatchObject({ name: 'A', octave: 4, cents: 0 });
    expect(mapFrequency(440 * 2 ** (10.5 / 1200))?.cents).toBeCloseTo(10.5, 5);
  });
  it('detects a stable sine with high confidence', () => {
    const candidate = detectPitchCandidates(sine(48000, 4096, 220), 48000)[0];
    expect(candidate.frequencyHz).toBeCloseTo(220, 0);
    expect(candidate.confidence).toBeGreaterThan(0.9);
  });
  it('locks only after repeated stable frames', () => {
    const processor = new TunerProcessor(48000), frame = sine(48000, 4096, 440);
    expect(processor.process(frame, 0).state).toBe('acquiring');
    expect(processor.process(frame, 33).state).toBe('acquiring');
    expect(processor.process(frame, 66)).toMatchObject({ note: 'A', octave: 4 });
  });
  it('holds the last note through a brief dropout and clears after silence', () => {
    const processor = new TunerProcessor(48000), frame = sine(48000, 4096, 440);
    for (let i = 0; i < 4; i++) processor.process(frame, i * 33);
    expect(processor.process(new Float32Array(4096), 400)).toMatchObject({ note: 'A', state: 'unstable' });
    expect(processor.process(new Float32Array(4096), 1500)).toMatchObject({ note: null, state: 'silence' });
  });
  it('resists a one-frame octave jump but accepts sustained evidence', () => {
    const processor = new TunerProcessor(48000), low = sine(48000, 4096, 110), high = sine(48000, 4096, 220);
    let reading;
    for (let i = 0; i < 4; i++) reading = processor.process(low, i * 33);
    expect(reading).toMatchObject({ note: 'A', octave: 2 });
    expect(processor.process(high, 132)).toMatchObject({ note: 'A', octave: 2 });
    for (let i = 0; i < 6; i++) reading = processor.process(high, 165 + i * 33);
    expect(reading).toMatchObject({ note: 'A', octave: 3 });
  });
  it('rejects a quiet frame when the volume gate is on and still tracks it without the gate', () => {
    const loud = sine(48000, 4096, 440, 0.5);
    const quiet = sine(48000, 4096, 440, 0.02);
    const play = (volumeGate: boolean) => {
      const processor = new TunerProcessor(48000, 440, volumeGate);
      let locked;
      for (let frame = 0; frame < 6; frame++) locked = processor.process(loud, frame * 33);
      return { locked, quiet: processor.process(quiet, 200), later: processor.process(quiet, 1200) };
    };
    const standard = play(false);
    const combined = play(true);
    expect(standard.locked).toMatchObject({ note: 'A', octave: 4 });
    expect(standard.quiet).toMatchObject({ note: 'A' });
    expect(standard.quiet?.state === 'locked' || standard.quiet?.state === 'in-tune').toBe(true);
    expect(combined.locked).toMatchObject({ note: 'A', octave: 4 });
    expect(combined.quiet).toMatchObject({ note: 'A', state: 'unstable' });
    expect(combined.later).toMatchObject({ note: null, state: 'silence' });
  });
  it('rejects white noise', () => {
    let seed = 17;
    const noise = Float32Array.from({ length: 4096 }, () => { seed = seed * 16807 % 2147483647; return (seed / 2147483647 - 0.5) * 0.16; });
    const processor = new TunerProcessor(48000);
    for (let i = 0; i < 5; i++) expect(processor.process(noise, i * 33).note).toBeNull();
  });
});
