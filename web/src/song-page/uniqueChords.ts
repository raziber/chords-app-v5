/** Collects the distinct canonical sounding chord names used on a song sheet. */
import { displayChordName } from '../music';
import type { Song } from '../types';

export type UniqueSongChord = {
  /** Transposed chord name displayed at the current step offset. */
  name: string;
  /** First-seen untransposed chord spelling from the song sheet. */
  sourceChord: string;
};

/** Collects each distinct sounding chord paired with the original spelling that produced it. */
export function uniqueSongChordEntries(
  song: Pick<Song, 'sections'>,
  steps: number,
): UniqueSongChord[] {
  const seen = new Set<string>();
  const entries: UniqueSongChord[] = [];
  for (const section of song.sections ?? []) {
    for (const line of section.lines) {
      for (const chord of line.chords ?? []) {
        const name = displayChordName(chord.chord, steps);
        if (!name || seen.has(name)) continue;
        seen.add(name);
        entries.push({ name, sourceChord: chord.chord });
      }
    }
  }
  return entries;
}

export function uniqueSongChords(song: Pick<Song, 'sections'>, steps: number): string[] {
  return uniqueSongChordEntries(song, steps).map((entry) => entry.name);
}
