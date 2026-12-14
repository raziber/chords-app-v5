/** Collects the distinct sounding chord names used on a song sheet. */
import { transposeChord } from '../music';
import type { Song } from '../types';

export function uniqueSongChords(song: Pick<Song, 'sections'>, steps: number): string[] {
  const seen = new Set<string>();
  const names: string[] = [];
  for (const section of song.sections ?? []) {
    for (const line of section.lines) {
      for (const chord of line.chords ?? []) {
        const name = transposeChord(chord.chord, steps);
        if (!name || seen.has(name)) continue;
        seen.add(name);
        names.push(name);
      }
    }
  }
  return names;
}
