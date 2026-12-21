import { describe, expect, it } from 'vitest'; import { autoCorrelate, chordPadding, noteFromFrequency, notesInKey, tabLabelsForTuning, transposeChord, tuningNotes } from './music';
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
    expect(tuningNotes('Whole-step down')).toEqual(['D', 'G', 'C', 'F', 'A', 'D']);
    expect(tuningNotes('DADGAD')).toEqual(['D', 'A', 'D', 'G', 'A', 'D']);
    expect(tuningNotes('G C E A')).toEqual(['G', 'C', 'E', 'A']);
    expect(tuningNotes('D A D F# A d')).toEqual(['D', 'A', 'D', 'F#', 'A', 'D']);
  });
  it('resolves common ukulele tunings independently of guitar standard tuning', () => {
    expect(tuningNotes('Standard', 'ukulele')).toEqual(['G', 'C', 'E', 'A']);
    expect(tuningNotes('D Tuning', 'ukulele')).toEqual(['A', 'D', 'F#', 'B']);
    expect(tuningNotes('Baritone', 'ukulele')).toEqual(['D', 'G', 'B', 'E']);
  });
  it('returns no invented notes for an unknown catalog label', () => expect(tuningNotes('Custom')).toEqual([]));
  it('resolves high-to-low tab string labels for presets and custom note lists', () => {
    expect(tabLabelsForTuning('Standard')).toEqual(['e', 'B', 'G', 'D', 'A', 'E']);
    expect(tabLabelsForTuning('Drop D')).toEqual(['e', 'B', 'G', 'D', 'A', 'D']);
    expect(tabLabelsForTuning('Half-step down')).toEqual(['eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb']);
    expect(tabLabelsForTuning('Whole-step down')).toEqual(['d', 'A', 'F', 'C', 'G', 'D']);
    expect(tabLabelsForTuning('Open G')).toEqual(['d', 'B', 'G', 'D', 'G', 'D']);
    expect(tabLabelsForTuning('Open D')).toEqual(['d', 'A', 'F#', 'D', 'A', 'D']);
    expect(tabLabelsForTuning('DADGAD')).toEqual(['d', 'A', 'G', 'D', 'A', 'D']);
    expect(tabLabelsForTuning('C G C G B e')).toEqual(['e', 'B', 'G', 'C', 'G', 'C']);
    expect(tabLabelsForTuning('C G C F A D')).toEqual(['D', 'A', 'F', 'C', 'G', 'C']);
    expect(tabLabelsForTuning('Standard', 'ukulele')).toEqual(['A', 'E', 'C', 'G']);
    expect(tabLabelsForTuning('')).toEqual([]);
    expect(tabLabelsForTuning('Custom')).toEqual([]);
  });
});
describe('autocorrelation', () => { it('finds a 440Hz sine-wave fundamental', () => { const rate = 44100; const samples = Float32Array.from({ length: 4096 }, (_, i) => Math.sin(2 * Math.PI * 440 * i / rate)); expect(autoCorrelate(samples, rate)).toBeCloseTo(440, 0); }); });
