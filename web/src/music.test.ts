import { describe, expect, it } from 'vitest'; import { autoCorrelate, chordPadding, noteFromFrequency, transposeChord } from './music';
describe('transposeChord', () => {
  it('preserves source enharmonic spelling when not transposed', () => {
    expect(transposeChord('Eb', 0)).toBe('Eb');
    expect(transposeChord('Cm/C#', 0)).toBe('Cm/C#');
  });
  it('preserves suffixes and bass notes', () => expect(transposeChord('Bbmaj7/D', 2)).toBe('Cmaj7/E'));
  it('prefers flats when transposing a flat root', () => expect(transposeChord('Ebmaj7', -2)).toBe('Dbmaj7'));
  it('wraps down', () => expect(transposeChord('C#m7', -2)).toBe('Bm7'));
});
describe('chord layout', () => { it('never overlaps prior chord', () => expect(chordPadding(2, 4)).toBe(5)); });
describe('tuner notes', () => { it('maps concert A', () => expect(noteFromFrequency(440)).toMatchObject({ name: 'A4', cents: 0 })); });
describe('autocorrelation', () => { it('finds a 440Hz sine-wave fundamental', () => { const rate = 44100; const samples = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(2 * Math.PI * 440 * i / rate)); expect(autoCorrelate(samples, rate)).toBeCloseTo(440, 0); }); });
