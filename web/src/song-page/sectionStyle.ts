/** Maps a song-section title onto the shared left-rail styles. */

export type SongSectionKind = 'measure' | 'verse' | 'prechorus' | 'chorus' | 'bridge';

const PRECHORUS = /pre[-\s]?chorus|prechorus|pre[-\s]?refrain|קדם[-\s]?פזמון|טרום[-\s]?פזמון/i;
const CHORUS = /\b(chorus|refrain|hook)\b|פזמון/i;
const BRIDGE = /\b(bridge|middle\s*8)\b|גשר/i;
const MEASURE = /\b(intro|outro|instrumental|interlude|solo|riff|ending|break)\b|פתיחה|סיום|נגינה/i;

/** Classifies a section name so every musical section can share one rail layout. */
export function songSectionKind(name: string): SongSectionKind {
  const label = name.trim();
  if (!label) return 'verse';
  if (PRECHORUS.test(label)) return 'prechorus';
  if (CHORUS.test(label)) return 'chorus';
  if (BRIDGE.test(label)) return 'bridge';
  if (MEASURE.test(label)) return 'measure';
  return 'verse';
}

export function songSectionClass(name: string): string {
  return `song-section song-section--${songSectionKind(name)}`;
}
