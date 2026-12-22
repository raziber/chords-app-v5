import { describe, expect, it } from 'vitest';
import {
  autoCorrelate,
  canonicalChordShapeName,
  chordPadding,
  displayChordName,
  isChordToken,
  noteFromFrequency,
  notesInKey,
  tabLabelsForTuning,
  transposeChord,
  tuningNotes,
} from './music';

describe('chord recognition and canonical shape naming', () => {
  it('recognizes half-diminished spellings across roots and slash basses', () => {
    for (const token of [
      'F#m7-5', 'F#m7b5', 'F#m7♭5', 'F♯m7♭5', 'F#ø7', 'F#ø',
      'F#m7(b5)', 'F#m7(-5)', 'F#m7(♭5)', 'F#min7-5', 'F#min7b5',
      'Bm7-5', 'Em7b5', 'Bbm7♭5', 'B♭ø7', 'Cø', 'Cø7', 'G#m7-5', 'Abø7',
      'F#m7-5/C', 'F#ø7/E', 'F#ø/E', 'Bm7b5/F',
    ]) {
      expect(isChordToken(token)).toBe(true);
    }
  });

  it('recognizes common extended, altered, dim, aug, sus, add, and mMaj7 variants', () => {
    for (const token of [
      'Cdim', 'Cdim7', 'Co7', 'C°', 'C°7', 'F#o7', 'F#°7', 'Bb°7/D',
      'Caug', 'Caug7', 'C+', 'C+5', 'C+7', 'G+', 'F#+', 'C+/G',
      'Dsus', 'Dsus2', 'Dsus4', 'D7sus', 'D7sus2', 'D7sus4', 'G9sus4',
      'Cadd9', 'Cadd2', 'Cadd4', 'Cadd11', 'Amadd9', 'C(add9)', 'Am(add9)',
      'G7#5', 'G7+5', 'G7b5', 'G7-5', 'G7♯5', 'G7♭5', 'A7#9', 'A7b9', 'A7+9', 'A7-9',
      'G7#11', 'G7b13', 'G7alt', 'Cmaj7#11', 'Cmaj7#5', 'G7#9b13', 'G7(b9,#5)',
      'CmMaj7', 'Cmmaj7', 'CmM7', 'CminMaj7', 'Cm(maj7)', 'Cm(Maj7)', 'Cm(M7)', 'CmΔ7',
      'CMaj7', 'Cmaj7', 'CM7', 'CΔ7', 'CΔ', 'C6/9', 'Cm6/9', 'C6/9/G', 'N.C.',
    ]) {
      expect(isChordToken(token)).toBe(true);
    }
  });

  it('rejects ordinary lyric words and non-chord tokens', () => {
    for (const word of [
      'Do', 'Go', 'Co', 'Be', 'As', 'At', 'An', 'AM', 'FM', 'GM', 'DM', 'CM',
      'Verse', 'Chorus', 'Bridge', 'Hello', 'Amen', 'Dad', 'Bad', 'Cab',
      'Dim', 'Aug', 'Add', 'Add9', 'Ebb', 'A-5', 'B-1', 'C-', 'A-',
      'A1', 'F16', 'B52', 'm7-5', 'ø7', 'N.C', 'שלום', 'בית',
    ]) {
      expect(isChordToken(word)).toBe(false);
    }
  });

  it('normalizes half-diminished and common variant spellings to canonical catalog shape names', () => {
    for (const variant of [
      'F#m7-5', 'F#m7b5', 'F#m7♭5', 'F♯m7♭5', 'F#ø7', 'F#ø',
      'F#m7(b5)', 'F#m7(-5)', 'F#m7(♭5)', 'F#min7-5', 'F#min7b5',
    ]) {
      expect(canonicalChordShapeName(variant)).toBe('F#m7b5');
    }
    expect(canonicalChordShapeName('Gm7-5')).toBe('Gm7b5');
    expect(canonicalChordShapeName('Gø7')).toBe('Gm7b5');
    expect(canonicalChordShapeName('Gø')).toBe('Gm7b5');
    expect(canonicalChordShapeName('F#m7-5/C')).toBe('F#m7b5/C');
    expect(canonicalChordShapeName('F#ø7/E')).toBe('F#m7b5/E');
    expect(canonicalChordShapeName('B♭ø7')).toBe('Bbm7b5');

    expect(canonicalChordShapeName('C°')).toBe('Cdim');
    expect(canonicalChordShapeName('C°7')).toBe('Cdim7');
    expect(canonicalChordShapeName('Co7')).toBe('Cdim7');
    expect(canonicalChordShapeName('C+')).toBe('Caug');
    expect(canonicalChordShapeName('C+5')).toBe('Caug');
    expect(canonicalChordShapeName('C+7')).toBe('Caug7');
    expect(canonicalChordShapeName('C+/G')).toBe('Caug/G');
    expect(canonicalChordShapeName('G7+5')).toBe('G7#5');
    expect(canonicalChordShapeName('G7(#5)')).toBe('G7#5');
    expect(canonicalChordShapeName('G7-5')).toBe('G7b5');
    expect(canonicalChordShapeName('A7-9')).toBe('A7b9');
    expect(canonicalChordShapeName('CmM7')).toBe('CmMaj7');
    expect(canonicalChordShapeName('Cmmaj7')).toBe('CmMaj7');
    expect(canonicalChordShapeName('CminMaj7')).toBe('CmMaj7');
    expect(canonicalChordShapeName('Cm(maj7)')).toBe('CmMaj7');
    expect(canonicalChordShapeName('CmΔ7')).toBe('CmMaj7');
    expect(canonicalChordShapeName('CM7')).toBe('Cmaj7');
    expect(canonicalChordShapeName('CMaj7')).toBe('Cmaj7');
    expect(canonicalChordShapeName('CΔ7')).toBe('Cmaj7');
    expect(canonicalChordShapeName('CΔ')).toBe('Cmaj7');
    expect(canonicalChordShapeName('C(add9)')).toBe('Cadd9');
    expect(canonicalChordShapeName('C(b5)')).toBe('C(b5)');
    expect(canonicalChordShapeName('C6/9')).toBe('C6/9');
    expect(canonicalChordShapeName('C6/9/G')).toBe('C6/9/G');
  });

  it('formats canonical chord display names at zero and non-zero transpositions', () => {
    expect(displayChordName('F#m7-5')).toBe('F#m7b5');
    expect(displayChordName('F#m7♭5')).toBe('F#m7b5');
    expect(displayChordName('F♯m7♭5')).toBe('F#m7b5');
    expect(displayChordName('F#ø7')).toBe('F#m7b5');
    expect(displayChordName('F#ø')).toBe('F#m7b5');
    expect(displayChordName('F#m7(-5)')).toBe('F#m7b5');
    expect(displayChordName('F#min7-5')).toBe('F#m7b5');
    expect(displayChordName('F#m7-5', 1)).toBe('Gm7b5');
    expect(displayChordName('F#ø7', 1)).toBe('Gm7b5');
    expect(displayChordName('F#m7-5/C', 1)).toBe('Gm7b5/C#');
    expect(displayChordName('B♭ø7', -2)).toBe('Abm7b5');
    expect(displayChordName('C°7', 2)).toBe('Ddim7');
    expect(displayChordName('Co7')).toBe('Cdim7');
    expect(displayChordName('C+', 2)).toBe('Daug');
    expect(displayChordName('G7+5', 2)).toBe('A7#5');
    expect(displayChordName('CmM7', 2)).toBe('DmMaj7');
    expect(displayChordName('CM7')).toBe('Cmaj7');
    expect(displayChordName('C(add9)')).toBe('Cadd9');
    expect(displayChordName('C6/9', 2)).toBe('D6/9');
    expect(displayChordName('N.C.', 3)).toBe('N.C.');
  });
});

describe('transposeChord', () => {
  it('preserves source enharmonic spelling when not transposed', () => {
    expect(transposeChord('Eb', 0)).toBe('Eb');
    expect(transposeChord('Cm/C#', 0)).toBe('Cm/C#');
    expect(transposeChord('F#m7-5', 0)).toBe('F#m7-5');
  });
  it('preserves suffixes and bass notes', () => expect(transposeChord('Bbmaj7/D', 2)).toBe('Cmaj7/E'));
  it('prefers flats when transposing a flat root', () => expect(transposeChord('Ebmaj7', -2)).toBe('Dbmaj7'));
  it('wraps down', () => expect(transposeChord('C#m7', -2)).toBe('Bm7'));
  it('transposes half-diminished and common variant spellings while preserving notation', () => {
    expect(transposeChord('F#m7-5', 1)).toBe('Gm7-5');
    expect(transposeChord('F#m7b5', 1)).toBe('Gm7b5');
    expect(transposeChord('F#m7♭5', 1)).toBe('Gm7♭5');
    expect(transposeChord('F♯m7♭5', 1)).toBe('Gm7♭5');
    expect(transposeChord('F#ø7', 1)).toBe('Gø7');
    expect(transposeChord('F#ø', 1)).toBe('Gø');
    expect(transposeChord('F#m7-5/C', 1)).toBe('Gm7-5/C#');
    expect(transposeChord('Bbm7-5', 2)).toBe('Cm7-5');
    expect(transposeChord('B♭ø7', -2)).toBe('Abø7');
    expect(transposeChord('F#°7', 1)).toBe('G°7');
    expect(transposeChord('C#o7', 1)).toBe('Do7');
    expect(transposeChord('C+', 2)).toBe('D+');
    expect(transposeChord('G7#5', 2)).toBe('A7#5');
    expect(transposeChord('CmMaj7', 2)).toBe('DmMaj7');
    expect(transposeChord('C6/9', 2)).toBe('D6/9');
    expect(transposeChord('N.C.', 3)).toBe('N.C.');
  });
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
