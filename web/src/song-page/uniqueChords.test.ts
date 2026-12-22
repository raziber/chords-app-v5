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

  it('canonicalizes and deduplicates variant chord spellings at 0 and transposed steps', () => {
    const song = {
      sections: [
        {
          name: 'Verse',
          lines: [
            {
              type: 'chords' as const,
              chords: [
                { chord: 'F#m7-5', position: 0 },
                { chord: 'F#ø7', position: 8 },
                { chord: 'F#m7b5', position: 14 },
                { chord: 'C°7', position: 22 },
                { chord: 'C+', position: 28 },
                { chord: 'CmM7', position: 32 },
              ],
            },
          ],
        },
      ],
    };

    expect(uniqueSongChords(song, 0)).toEqual(['F#m7b5', 'Cdim7', 'Caug', 'CmMaj7']);
    expect(uniqueSongChordEntries(song, 1)).toEqual([
      { name: 'Gm7b5', sourceChord: 'F#m7-5' },
      { name: 'C#dim7', sourceChord: 'C°7' },
      { name: 'C#aug', sourceChord: 'C+' },
      { name: 'C#mMaj7', sourceChord: 'CmM7' },
    ]);
  });
});
