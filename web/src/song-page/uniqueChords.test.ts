import { describe, expect, it } from 'vitest';
import { uniqueSongChordEntries, uniqueSongChords } from './uniqueChords';

describe('unique song chords', () => {
  it('lists each transposed chord once in first-seen order', () => {
    expect(uniqueSongChords({
      sections: [
        { name: 'Intro', lines: [{ type: 'chords', chords: [{ chord: 'Am7', position: 0 }, { chord: 'F', position: 8 }] }] },
        { name: 'Verse', lines: [{ type: 'chords', chords: [{ chord: 'F', position: 0 }, { chord: 'C', position: 6 }, { chord: 'Am7', position: 12 }] }] },
      ],
    }, 2)).toEqual(['Bm7', 'G', 'D']);
  });

  it('pairs each distinct transposed chord with its first-seen original spelling', () => {
    expect(uniqueSongChordEntries({
      sections: [
        { name: 'Intro', lines: [{ type: 'chords', chords: [{ chord: 'Bb', position: 0 }, { chord: 'F', position: 6 }] }] },
        { name: 'Verse', lines: [{ type: 'chords', chords: [{ chord: 'Bb', position: 0 }, { chord: 'C#', position: 8 }, { chord: 'Db', position: 12 }] }] },
      ],
    }, 1)).toEqual([
      { name: 'B', sourceChord: 'Bb' },
      { name: 'F#', sourceChord: 'F' },
      { name: 'D', sourceChord: 'C#' },
    ]);
  });
});
