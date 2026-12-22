/** Maps song sections onto the shared left-rail styles and resolves pre-section info blocks. */
import { isChordToken } from '../music';
import { isTabStaffLine, prepareReaderLines } from './tabParse';
import type { Chord, Line, SectionDirection, Song, SongSection } from '../types';

export type SongSectionKind = 'info' | 'measure' | 'verse' | 'prechorus' | 'chorus' | 'bridge';

const PRECHORUS = /pre[-\s]?chorus|prechorus|pre[-\s]?refrain|קדם[-\s]?פזמון|טרום[-\s]?פזמון/i;
const CHORUS = /\b(chorus|refrain|hook)\b|פזמון/i;
const BRIDGE = /\b(bridge|middle\s*8)\b|גשר/i;
const MEASURE = /\b(intro|outro|instrumental|interlude|solo|riff|ending|break)\b|פתיחה|סיום|נגינה/i;

const SECTION_HEADER_LINE = /^\s*\[(?!tab\b|\/tab\b|ch\b|\/ch\b)([^\[\]]{1,80})\]\s*$/;
const SECTION_LTR_SUFFIX = /^(.+?)\s*(?:->|>-|>|→|⟶)$/;
const SECTION_RTL_SUFFIX = /^(.+?)\s*(?:<-|-<|<|←|⟵)$/;
const SECTION_DIRECTION_SUFFIX = /\s*(?:->|>-|<-|-<|>|<|→|←|⟶|⟵)\s*$/;
const BARE_DIRECTION_MARKER = /^(?:->|>-|<-|-<|>|<|→|←|⟶|⟵)$/;
const UG_CHORD_TAG = /\[ch\](.*?)\[\/ch\]/g;
const UG_TAB_BLOCK = /\[tab\]([\s\S]*?)\[\/tab\]/g;

export type ParsedSectionHeader = {
  name: string;
  direction?: SectionDirection;
  ltr: boolean;
};

/** Resolves a section's explicit chord direction, treating legacy `ltr: true` as `'ltr'`. */
export function sectionDirection(
  section: Pick<SongSection, 'direction' | 'ltr'>,
): SectionDirection | undefined {
  if (section.direction === 'ltr' || section.direction === 'rtl') return section.direction;
  if (section.ltr === true) return 'ltr';
  return undefined;
}

/** Returns the section's explicit direction when it differs from the song's overall direction. */
export function sectionDirectionIndicator(
  section: Pick<SongSection, 'direction' | 'ltr'>,
  songDir: SectionDirection,
): SectionDirection | undefined {
  const explicit = sectionDirection(section);
  return explicit && explicit !== songDir ? explicit : undefined;
}

/**
 * Editor-preview indicator: an explicit marker (`[Section ->]`/`[Section <-]`)
 * always shows its arrow, even when it matches the song direction, so the
 * author can see the marker took effect. The reader stays differing-only.
 */
export function editorSectionDirectionIndicator(
  section: Pick<SongSection, 'direction' | 'ltr'>,
): SectionDirection | undefined {
  return sectionDirection(section);
}

/** Detects a trailing direction arrow suffix (`->`, `<-`, `>-`, `-<`, `>`, `<`, `→`, `←`) on a raw section name. */
export function extractSectionDirectionSuffix(value: string): SectionDirection | undefined {
  const trimmed = value.trim().replace(/^\[+|\]+$/g, '').trim();
  if (!trimmed || BARE_DIRECTION_MARKER.test(trimmed)) return undefined;
  if (SECTION_LTR_SUFFIX.test(trimmed)) return 'ltr';
  if (SECTION_RTL_SUFFIX.test(trimmed)) return 'rtl';
  return undefined;
}

/**
 * Parses a standalone `[Section]`, `[Section ->]`, or `[Section <-]` header line.
 * Accepts reversed ASCII (`>-` as LTR, `-<` as RTL), legacy `>`/`<`, and unicode arrow markers on parse.
 * Returns null for non-header lines, bare markers, and standalone bracketed chord tokens.
 */
export function parseSectionHeader(line: string): ParsedSectionHeader | null {
  const match = line.match(SECTION_HEADER_LINE);
  if (!match) return null;
  const inner = match[1].trim();
  if (!inner || BARE_DIRECTION_MARKER.test(inner) || isChordToken(inner)) return null;
  const ltrMatch = inner.match(SECTION_LTR_SUFFIX);
  if (ltrMatch) {
    const name = ltrMatch[1].trim();
    if (!name || BARE_DIRECTION_MARKER.test(name) || isChordToken(name)) return null;
    return { name, direction: 'ltr', ltr: true };
  }
  const rtlMatch = inner.match(SECTION_RTL_SUFFIX);
  if (rtlMatch) {
    const name = rtlMatch[1].trim();
    if (!name || BARE_DIRECTION_MARKER.test(name) || isChordToken(name)) return null;
    return { name, direction: 'rtl', ltr: false };
  }
  return { name: inner, ltr: false };
}

/** Formats a section header cleanly for editor text, appending ` ->` or ` <-` for explicit direction. */
export function formatSectionHeader(
  name: string,
  direction?: SectionDirection | boolean,
): string {
  const resolved: SectionDirection | undefined =
    direction === true ? 'ltr' : direction === 'ltr' || direction === 'rtl' ? direction : undefined;
  const clean =
    name
      .trim()
      .replace(/^\[+|\]+$/g, '')
      .replace(SECTION_DIRECTION_SUFFIX, '')
      .trim() || 'Verse';
  if (resolved === 'ltr') return `[${clean} ->]`;
  if (resolved === 'rtl') return `[${clean} <-]`;
  return `[${clean}]`;
}

function hasVisibleLines(lines: readonly Line[]): boolean {
  return lines.some((line) => {
    if (line.type === 'empty') return false;
    if (line.type === 'lyrics') return Boolean((line.text ?? '').trim());
    if (line.type === 'chords') return Boolean(line.chords?.length);
    if (line.type === 'tab') {
      return Boolean(
        line.staff?.strings?.length ||
          line.lines?.some((entry) => entry.trim()) ||
          line.text?.trim(),
      );
    }
    return false;
  });
}

function trimEmptyEdgeLines(lines: readonly Line[]): Line[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].type === 'empty') start += 1;
  while (end > start && lines[end - 1].type === 'empty') end -= 1;
  return lines.slice(start, end);
}

function sectionHeaderName(line: string): string | null {
  return parseSectionHeader(line)?.name ?? null;
}

function parseUgChordLine(line: string): Chord[] {
  const chords: Chord[] = [];
  let visualPosition = 0;
  let lastTagEnd = 0;
  for (const match of line.matchAll(UG_CHORD_TAG)) {
    const start = match.index ?? 0;
    visualPosition += line.slice(lastTagEnd, start).length;
    chords.push({ chord: match[1], position: visualPosition });
    visualPosition += match[1].length;
    lastTagEnd = start + match[0].length;
  }
  return chords;
}

function classifyPreambleLine(line: string, out: Line[]): void {
  if (!line.trim()) {
    out.push({ type: 'empty' });
    return;
  }
  if (/\[ch\]/.test(line)) {
    const outside = line.replace(UG_CHORD_TAG, '');
    if (/[A-Za-z]{2,}|[\u0590-\u05ff]|=/.test(outside)) {
      out.push({ type: 'lyrics', text: line.replace(/\[\/?ch\]/g, '') });
    } else {
      out.push({ type: 'chords', chords: parseUgChordLine(line) });
    }
    return;
  }
  if (isTabStaffLine(line)) {
    out.push({ type: 'lyrics', text: line });
    return;
  }
  const tokens = [...line.matchAll(/\S+/g)];
  if (tokens.length > 0 && tokens.every((token) => isChordToken(token[0]))) {
    out.push({
      type: 'chords',
      chords: tokens.map((token) => ({ chord: token[0], position: token.index ?? 0 })),
    });
    return;
  }
  out.push({ type: 'lyrics', text: line });
}

function parseRawPreamble(preambleText: string): SongSection[] {
  const sections: SongSection[] = [];
  let name = '';
  let direction: SectionDirection | undefined;
  let lines: Line[] = [];

  const flush = () => {
    const cleaned = !name ? trimEmptyEdgeLines(lines) : lines;
    if (name ? cleaned.length > 0 : hasVisibleLines(cleaned)) {
      sections.push({
        name,
        ...(!name ? { kind: 'info' as const } : {}),
        ...(name && direction ? { direction } : {}),
        ...(name && direction === 'ltr' ? { ltr: true } : {}),
        lines: prepareReaderLines(cleaned),
      });
    }
    name = '';
    direction = undefined;
    lines = [];
  };

  const pushRegular = (chunk: string) => {
    for (const rawLine of chunk.split('\n')) {
      const header = parseSectionHeader(rawLine);
      if (header !== null) {
        flush();
        name = header.name;
        direction = header.direction;
      } else {
        classifyPreambleLine(rawLine, lines);
      }
    }
  };

  let lastIndex = 0;
  for (const match of preambleText.matchAll(UG_TAB_BLOCK)) {
    const start = match.index ?? 0;
    pushRegular(preambleText.slice(lastIndex, start));
    const innerLines = match[1]
      .split('\n')
      .map((entry) => entry.replace(/\r/g, '').trimEnd())
      .filter((entry) => entry.length > 0);
    for (const innerLine of innerLines) {
      classifyPreambleLine(innerLine, lines);
    }
    lastIndex = start + match[0].length;
  }
  pushRegular(preambleText.slice(lastIndex));
  flush();
  return sections;
}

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

/**
 * Resolves display sections for a song, recovering pre-section info blocks from
 * `raw_content` when stored sections omitted leading preamble lines or lost `kind: 'info'`,
 * and dropping empty leading info shells.
 */
export function resolveSongSections(song: Pick<Song, 'sections' | 'raw_content'>): SongSection[] {
  const sections = song.sections ?? [];
  if (!sections.length) return [];

  if (isInfoSection(sections[0], 0, sections)) {
    return hasVisibleLines(sections[0].lines) ? sections : sections.slice(1);
  }

  const raw = typeof song.raw_content === 'string' ? song.raw_content : '';
  if (!raw.trim()) return sections;

  const rawLines = raw.replace(/\r\n?/g, '\n').split('\n');
  const headers: { name: string; lineIndex: number }[] = [];
  for (let index = 0; index < rawLines.length; index += 1) {
    const header = sectionHeaderName(rawLines[index]);
    if (header !== null) headers.push({ name: header, lineIndex: index });
  }
  if (!headers.length) return sections;

  const firstHeader = headers[0];
  const firstSectionName = sections[0].name.trim();
  const hasLeadingText = rawLines
    .slice(0, firstHeader.lineIndex)
    .some((line) => Boolean(line.trim()));

  if (
    hasLeadingText &&
    sections.length > 1 &&
    firstSectionName.toLowerCase() === 'verse' &&
    firstHeader.name.toLowerCase() !== 'verse' &&
    sections[1].name.trim().toLowerCase() === firstHeader.name.toLowerCase()
  ) {
    return [{ ...sections[0], name: '', kind: 'info' }, ...sections.slice(1)];
  }

  const matchingHeader = headers.find(
    (entry) => entry.name.toLowerCase() === firstSectionName.toLowerCase(),
  );
  if (!matchingHeader || matchingHeader.lineIndex === 0) return sections;

  const preambleText = rawLines.slice(0, matchingHeader.lineIndex).join('\n');
  if (!preambleText.trim()) return sections;

  const recovered = parseRawPreamble(preambleText);
  if (!recovered.length) return sections;
  return [...recovered, ...sections];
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
