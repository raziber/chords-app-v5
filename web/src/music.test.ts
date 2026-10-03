import { describe, expect, it } from 'vitest'; import { autoCorrelate, chordPadding, noteFromFrequency, notesInKey, transposeChord, tuningNotes } from './music';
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
describe('key notes', () => {
  it('returns major and minor scales with suitable accidentals', () => {
    expect(notesInKey('C Major')).toEqual(['C', 'D', 'E', 'F', 'G', 'A', 'B']);
    expect(notesInKey('Eb')).toEqual(['Eb', 'F', 'G', 'Ab', 'Bb', 'C', 'D']);
    expect(notesInKey('A minor')).toEqual(['A', 'B', 'C', 'D', 'E', 'F', 'G']);
    expect(notesInKey('F# major')).toEqual(['F#', 'G#', 'A#', 'B', 'C#', 'D#', 'E#']);
  });
  it('rejects unavailable keys', () => {
    expect(notesInKey('unknown')).toEqual([]);
  });
});
describe('tuning notes', () => {
  it('resolves catalog labels and catalog note sequences low-to-high', () => {
    expect(tuningNotes('Standard')).toEqual(['E', 'A', 'D', 'G', 'B', 'E']);
    expect(tuningNotes('Drop D')).toEqual(['D', 'A', 'D', 'G', 'B', 'E']);
    expect(tuningNotes('G C E A')).toEqual(['G', 'C', 'E', 'A']);
  });
  it('resolves common ukulele tunings independently of guitar standard tuning', () => {
    expect(tuningNotes('Standard', 'ukulele')).toEqual(['G', 'C', 'E', 'A']);
    expect(tuningNotes('D Tuning', 'ukulele')).toEqual(['A', 'D', 'F#', 'B']);
    expect(tuningNotes('Baritone', 'ukulele')).toEqual(['D', 'G', 'B', 'E']);
  });
  it('returns no invented notes for an unknown catalog label', () => expect(tuningNotes('Custom')).toEqual([]));
});
describe('autocorrelation', () => { it('finds a 440Hz sine-wave fundamental', () => { const rate = 44100; const samples = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(2 * Math.PI * 440 * i / rate)); expect(autoCorrelate(samples, rate)).toBeCloseTo(440, 0); }); });
