/** Maps a song-section title onto the shared left-rail styles. */

export type SongSectionKind = 'info' | 'measure' | 'verse' | 'prechorus' | 'chorus' | 'bridge';

const PRECHORUS = /pre[-\s]?chorus|prechorus|pre[-\s]?refrain|קדם[-\s]?פזמון|טרום[-\s]?פזמון/i;
const CHORUS = /\b(chorus|refrain|hook)\b|פזמון/i;
const BRIDGE = /\b(bridge|middle\s*8)\b|גשר/i;
const MEASURE = /\b(intro|outro|instrumental|interlude|solo|riff|ending|break)\b|פתיחה|סיום|נגינה/i;

/**
 * Returns true when a section represents pre-section notes/information rather than
 * a musical section: either marked explicitly with `kind: 'info'` or a nameless
 * leading block preceding at least one named section (e.g. catalog songs).
 */
export function isInfoSection(
  section: { name: string; kind?: string },
  index: number,
  sections: readonly { name: string; kind?: string }[],
): boolean {
  if (section.kind === 'info') return true;
  return (
    index === 0 &&
    !section.name.trim() &&
    sections.some((other, otherIndex) => otherIndex > 0 && Boolean(other.name.trim()))
  );
}

/** Classifies a section name so every musical section can share one rail layout. */
export function songSectionKind(name: string, explicitKind?: SongSectionKind): SongSectionKind {
  if (explicitKind) return explicitKind;
  const label = name.trim();
  if (!label) return 'verse';
  if (PRECHORUS.test(label)) return 'prechorus';
  if (CHORUS.test(label)) return 'chorus';
  if (BRIDGE.test(label)) return 'bridge';
  if (MEASURE.test(label)) return 'measure';
  return 'verse';
}

export function songSectionClass(name: string, explicitKind?: SongSectionKind): string {
  return `song-section song-section--${songSectionKind(name, explicitKind)}`;
}
