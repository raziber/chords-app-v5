/**
 * Song editor parsing, insertion helpers, validation, and local draft persistence.
 *
 * Keeps all text transformations pure so cursor math, chord-over-lyrics alignment,
 * pasted ChordPro-style inline bracket chord parsing, and ASCII tab parsing stay
 * deterministic and testable.
 */
import { isChordToken, tabLabelsForTuning } from '../music';
import {
  extractSectionDirectionSuffix,
  formatSectionHeader,
  isInfoSection,
  parseSectionHeader,
  resolveSongSections,
  sectionDirection,
} from '../song-page/sectionStyle';
import { isTabStaffLine, prepareReaderLines } from '../song-page/tabParse';
import {
  applySectionDirectionMarkersToRaw,
  editableSongText,
  songDirection,
} from '../song-page/songPageUtils';
import type { Chord, CreateSongInput, Line, SectionDirection, Song, SongStatus, StrummingPattern } from '../types';

export type SongDraft = {
  id?: string;
  title: string;
  artist: string;
  tonality: string;
  capo: string;
  bpm: string;
  tuning: string;
  body: string;
  /** Uploaded cover as a compressed image data URL; undefined uses the generative cover. */
  coverImage?: string;
  strummings?: StrummingPattern[];
};

export type DraftValidationErrors = {
  title?: string;
  body?: string;
  bpm?: string;
  capo?: string;
};

export type TextEditResult = {
  value: string;
  selectionStart: number;
  selectionEnd: number;
};

export const CREATE_SONG_DRAFT_KEY = 'chords.createSong.draft.v1';
export const DRAFT_PREVIEW_SONG_ID = 'draft-preview';

export const EMPTY_SONG_DRAFT: SongDraft = {
  title: '',
  artist: '',
  tonality: '',
  capo: '',
  bpm: '',
  tuning: '',
  body: '',
};

export const SECTION_PRESETS = ['Verse', 'Chorus', 'Pre-Chorus', 'Bridge', 'Intro', 'Outro', 'Solo'] as const;

export const COMMON_CHORDS = [
  'C', 'G', 'D', 'Em', 'Am', 'F', 'A', 'E', 'Dm', 'Bm', 'B7', 'G7', 'Cadd9', 'Dsus4', 'F#m',
] as const;

export const MAJOR_KEY_OPTIONS = [
  'C', 'C#', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'Gb', 'G', 'Ab', 'A', 'Bb', 'B',
] as const;

export const MINOR_KEY_OPTIONS = [
  'Cm', 'C#m', 'Dm', 'D#m', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'G#m', 'Abm', 'Am', 'Bbm', 'Bm',
] as const;

export const KEY_OPTIONS = [...MAJOR_KEY_OPTIONS, ...MINOR_KEY_OPTIONS] as const;

export const CAPO_MIN = 0;
export const CAPO_MAX = 24;

/**
 * Returns the draft's key value when a loaded song has a non-empty custom key
 * outside `KEY_OPTIONS`, so the key dropdown preserves it as the selected option.
 */
export function resolveCustomKeyOption(tonality: string): string | null {
  if (!tonality.trim()) return null;
  return (KEY_OPTIONS as readonly string[]).includes(tonality) ? null : tonality;
}

/**
 * Returns true when a keydown event should be permitted in the numeric capo input.
 * Allows modifier shortcuts, control/navigation keys, and ASCII digits 0–9 only.
 */
export function isAllowedCapoKey(
  key: string,
  modifiers: { ctrlKey?: boolean; metaKey?: boolean; altKey?: boolean } = {},
): boolean {
  if (modifiers.ctrlKey || modifiers.metaKey || modifiers.altKey) return true;
  if (key.length !== 1) return true;
  return /^[0-9]$/.test(key);
}

/**
 * Normalizes capo input text to empty or a clamped whole fret number in 0..24.
 * Rejects non-numeric input by returning `previousValue`.
 */
export function normalizeCapoInput(raw: string, previousValue = ''): string {
  const trimmed = raw.trim();
  if (!trimmed) return '';
  if (!/^-?\d+$/.test(trimmed)) return previousValue;
  const parsed = Number.parseInt(trimmed, 10);
  const clamped = Math.max(CAPO_MIN, Math.min(CAPO_MAX, parsed));
  return String(clamped);
}

export type TuningPreset = {
  value: string;
  label: string;
  notes: readonly string[];
};

export const CUSTOM_TUNING_OPTION = '__custom__';

export const TUNING_PRESETS: readonly TuningPreset[] = [
  { value: 'Standard', label: 'Standard (E A D G B e)', notes: ['E', 'A', 'D', 'G', 'B', 'e'] },
  { value: 'Drop D', label: 'Drop D (D A D G B e)', notes: ['D', 'A', 'D', 'G', 'B', 'e'] },
  { value: 'Half-step down', label: 'Half-step down (Eb Ab Db Gb Bb eb)', notes: ['Eb', 'Ab', 'Db', 'Gb', 'Bb', 'eb'] },
  { value: 'Whole-step down', label: 'Whole-step down (D G C F A d)', notes: ['D', 'G', 'C', 'F', 'A', 'd'] },
  { value: 'Open G', label: 'Open G (D G D G B d)', notes: ['D', 'G', 'D', 'G', 'B', 'd'] },
  { value: 'Open D', label: 'Open D (D A D F# A d)', notes: ['D', 'A', 'D', 'F#', 'A', 'd'] },
  { value: 'DADGAD', label: 'DADGAD (D A D G A d)', notes: ['D', 'A', 'D', 'G', 'A', 'd'] },
] as const;

export const TUNING_OPTIONS = TUNING_PRESETS.map((preset) => preset.value);

/** Returns the matching preset tuning value, or null when the tuning is custom. */
export function findTuningPreset(tuning: string): string | null {
  const trimmed = tuning.trim();
  if (!trimmed) return 'Standard';
  const match = TUNING_PRESETS.find((preset) => preset.value.toLowerCase() === trimmed.toLowerCase());
  return match ? match.value : null;
}

export const SIX_STRING_TAB_TEMPLATE = [
  'e|--------------------------------|',
  'B|--------------------------------|',
  'G|--------------------------------|',
  'D|--------------------------------|',
  'A|--------------------------------|',
  'E|--------------------------------|',
].join('\n');

const TAB_LINE_PREFIX_PATTERN = /^([^\S\n]*)([A-Ga-g](?:#|b|♯|♭)?)[^\S\n]*(\|.*)$/;

type PrefixEdit = {
  start: number;
  oldEnd: number;
  newLen: number;
};

function padTabLabels(labels: readonly string[]): string[] {
  const width = Math.max(1, ...labels.map((label) => label.length));
  return labels.map((label) => label.padEnd(width, ' '));
}

function detectTabBlockStaffSize(blockLabels: readonly string[]): number | null {
  const count = blockLabels.length;
  if (count < 4) return null;
  for (let size = 4; size <= 8; size += 1) {
    if (count < size || count % size !== 0) continue;
    if (count === size) return size;
    const repeatsAll = blockLabels.every(
      (label, index) => label.toLowerCase() === blockLabels[index % size].toLowerCase(),
    );
    if (repeatsAll) return size;
  }
  return null;
}

function mapSelectionOffset(offset: number, edits: readonly PrefixEdit[]): number {
  let shifted = offset;
  for (const edit of edits) {
    if (offset <= edit.start) break;
    if (offset >= edit.oldEnd) {
      shifted += edit.newLen - (edit.oldEnd - edit.start);
    } else {
      const offsetInOld = offset - edit.start;
      const clampedInNew = Math.min(offsetInOld, edit.newLen);
      shifted += clampedInNew - offsetInOld;
      break;
    }
  }
  return shifted;
}

/** Builds an aligned ASCII tab block template with high-to-low string labels for the tuning. */
export function buildTabBlockTemplate(tuning?: string): string {
  const resolved = tabLabelsForTuning(tuning);
  const labels = resolved.length >= 4 ? resolved : ['e', 'B', 'G', 'D', 'A', 'E'];
  return padTabLabels(labels).map((label) => `${label}|--------------------------------|`).join('\n');
}

export const EXAMPLE_SONG_BODY = `[Intro]
e|---0-------3-------0------------|
B|---1-------0-------1------------|
G|---2-------0-------0------------|
D|---2-------0-------2------------|
A|---0-------2-------3------------|
E|-----------3--------------------|

[Verse]
Am              G
Quiet strings before the rain
F               C        G
Finding a home inside the melody

[Chorus]
F          C
Write the chords right over words
G               Am
Aligned cleanly as you play`;

export { isChordToken };

const INLINE_BRACKET_PATTERN = /\[([^\[\]]+)\]/g;

/** Returns true when every non-whitespace token on a line is a chord symbol. */
export function isChordOnlyLine(line: string): boolean {
  const tokens = [...line.matchAll(/\S+/g)];
  return tokens.length > 0 && tokens.every((token) => isChordToken(token[0]));
}

/**
 * Extracts inline `[Chord]` markers from a line into a chord row and stripped lyric text.
 * Returns null when the line contains no valid bracketed chord tokens.
 */
export function parseInlineChordLine(line: string): { chords: Chord[]; lyrics: string } | null {
  const matches = [...line.matchAll(INLINE_BRACKET_PATTERN)];
  if (!matches.length) return null;
  const hasChord = matches.some((match) => isChordToken(match[1]));
  if (!hasChord) return null;

  const chords: Chord[] = [];
  let lyrics = '';
  let cursor = 0;
  for (const match of matches) {
    const start = match.index ?? 0;
    const raw = match[0];
    const inner = match[1].trim();
    lyrics += line.slice(cursor, start);
    if (isChordToken(inner)) {
      chords.push({ chord: inner, position: lyrics.length });
    } else {
      lyrics += raw;
    }
    cursor = start + raw.length;
  }
  lyrics += line.slice(cursor);
  return { chords, lyrics };
}

function trimSectionEdges(lines: Line[]): Line[] {
  let start = 0;
  let end = lines.length;
  while (start < end && lines[start].type === 'empty') start += 1;
  while (end > start && lines[end - 1].type === 'empty') end -= 1;
  return lines.slice(start, end);
}

/**
 * Parses song editor text into reader sections supporting:
 * - Pre-section information blocks (content before the first `[Section]` header)
 * - `[Section]`, `[Section ->]` (LTR chords), and `[Section <-]` (RTL chords) headers
 * - Chord-only lines above lyric lines
 * - Inline `[Chord]` markers converted to aligned chord-above-lyric rows
 * - ASCII guitar/bass/ukulele tablature blocks via `prepareReaderLines`
 */
export function parseSongEditorBody(body: string): NonNullable<Song['sections']> {
  const sections: NonNullable<Song['sections']> = [];
  let section: { name: string; lines: Line[]; direction?: SectionDirection } = { name: 'Verse', lines: [] };
  let explicitSection = false;

  const flush = (asInfo = false) => {
    const trimmed = trimSectionEdges(section.lines);
    if (trimmed.length > 0) {
      sections.push({
        name: asInfo ? '' : section.name,
        ...(asInfo ? { kind: 'info' as const } : {}),
        ...(!asInfo && section.direction ? { direction: section.direction } : {}),
        ...(!asInfo && section.direction === 'ltr' ? { ltr: true } : {}),
        lines: prepareReaderLines(trimmed),
      });
    }
  };

  for (const rawLine of body.replaceAll('\r', '').split('\n')) {
    const trimmed = rawLine.trim();
    const parsedHeader = parseSectionHeader(trimmed);
    if (parsedHeader && !isChordToken(parsedHeader.name)) {
      flush(!explicitSection);
      section = {
        name: parsedHeader.name,
        ...(parsedHeader.direction ? { direction: parsedHeader.direction } : {}),
        lines: [],
      };
      explicitSection = true;
      continue;
    }
    if (!trimmed) {
      section.lines.push({ type: 'empty' });
      continue;
    }
    if (isTabStaffLine(rawLine)) {
      section.lines.push({ type: 'lyrics', text: rawLine });
      continue;
    }
    const inline = parseInlineChordLine(rawLine);
    if (inline) {
      section.lines.push({ type: 'chords', chords: inline.chords });
      if (inline.lyrics.trim()) {
        section.lines.push({ type: 'lyrics', text: inline.lyrics });
      }
      continue;
    }
    const tokens = [...rawLine.matchAll(/\S+/g)];
    if (tokens.length > 0 && tokens.every((token) => isChordToken(token[0]))) {
      section.lines.push({
        type: 'chords',
        chords: tokens.map((token) => ({ chord: token[0], position: token.index ?? 0 })),
      });
      continue;
    }
    section.lines.push({ type: 'lyrics', text: rawLine });
  }
  flush(false);

  if (!sections.length && explicitSection) return [];
  return sections;
}

/** Inserts a `[Section]`, `[Section ->]`, or `[Section <-]` header cleanly on its own line at the cursor. */
export function insertSectionAtCursor(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  sectionName: string,
  options: { direction?: SectionDirection; ltr?: boolean } = {},
): TextEditResult {
  const stripped = sectionName.trim().replace(/^\[+|\]+$/g, '');
  const explicitDirection: SectionDirection | undefined =
    options.direction ??
    (options.ltr ? 'ltr' : extractSectionDirectionSuffix(stripped));
  const header = formatSectionHeader(stripped, explicitDirection);
  const before = value.slice(0, selectionStart);
  const after = value.slice(selectionEnd);
  let prefix = '';
  if (before.length > 0) {
    if (before.endsWith('\n\n')) prefix = '';
    else if (before.endsWith('\n')) prefix = '\n';
    else prefix = '\n\n';
  }
  const suffix = '\n';
  const insertion = `${prefix}${header}${suffix}`;
  const nextValue = `${before}${insertion}${after}`;
  const caret = before.length + insertion.length;
  return { value: nextValue, selectionStart: caret, selectionEnd: caret };
}

export type ActiveSectionDirection = {
  hasSection: boolean;
  sectionName: string | null;
  direction?: SectionDirection;
  ltr: boolean;
};

type LocatedSectionHeader = {
  lineStart: number;
  lineEnd: number;
  lineText: string;
  name: string;
  direction?: SectionDirection;
};

/**
 * Cycles a section's explicit chord direction relative to the song's direction:
 * unmarked -> opposite of song direction -> song direction -> unmarked.
 */
export function nextSectionDirection(
  current: SectionDirection | undefined,
  songDir: SectionDirection = 'rtl',
): SectionDirection | undefined {
  const opposite: SectionDirection = songDir === 'rtl' ? 'ltr' : 'rtl';
  if (current === undefined) return opposite;
  if (current === opposite) return songDir;
  return undefined;
}

function findSectionHeaderAtOrBeforeCursor(
  value: string,
  selectionStart: number,
): LocatedSectionHeader | null {
  const clamped = Math.max(0, Math.min(value.length, selectionStart));
  const lines = value.split('\n');
  let offset = 0;
  let cursorLine = 0;
  const starts: number[] = new Array(lines.length);
  for (let index = 0; index < lines.length; index += 1) {
    starts[index] = offset;
    const end = offset + lines[index].length;
    if (clamped >= offset && clamped <= end) {
      cursorLine = index;
    }
    offset = end + 1;
  }

  for (let index = cursorLine; index >= 0; index -= 1) {
    const lineText = lines[index];
    const parsed = parseSectionHeader(lineText);
    if (parsed && !isChordToken(parsed.name)) {
      return {
        lineStart: starts[index],
        lineEnd: starts[index] + lineText.length,
        lineText,
        name: parsed.name,
        direction: parsed.direction,
      };
    }
  }
  return null;
}

/** Reports the section header enclosing `selectionStart` and its explicit direction marker, if any. */
export function getSectionDirectionAtCursor(value: string, selectionStart: number): ActiveSectionDirection {
  const found = findSectionHeaderAtOrBeforeCursor(value, selectionStart);
  if (!found) return { hasSection: false, sectionName: null, ltr: false };
  return {
    hasSection: true,
    sectionName: found.name,
    ...(found.direction ? { direction: found.direction } : {}),
    ltr: found.direction === 'ltr',
  };
}

export const getSectionLtrAtCursor = getSectionDirectionAtCursor;

/**
 * Cycles the section header enclosing the cursor through explicit direction markers
 * (`->`, `<-`, and unmarked) relative to `songDir`, keeping selection offsets aligned.
 */
export function toggleSectionDirectionAtCursor(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  songDir: SectionDirection = 'rtl',
): TextEditResult {
  const found = findSectionHeaderAtOrBeforeCursor(value, selectionStart);
  if (!found) return { value, selectionStart, selectionEnd };

  const nextDirection = nextSectionDirection(found.direction, songDir);
  const nextHeader = formatSectionHeader(found.name, nextDirection);
  const nextLine = found.lineText.replace(/\[[^\[\]]{1,80}\]/, nextHeader);
  if (nextLine === found.lineText) return { value, selectionStart, selectionEnd };

  const delta = nextLine.length - found.lineText.length;
  const nextValue = `${value.slice(0, found.lineStart)}${nextLine}${value.slice(found.lineEnd)}`;
  const adjustOffset = (pos: number): number => {
    if (pos > found.lineEnd) return pos + delta;
    if (pos >= found.lineStart) {
      const bracketClose = found.lineStart + found.lineText.lastIndexOf(']');
      if (pos >= bracketClose) return Math.max(found.lineStart, pos + delta);
      return Math.min(pos, found.lineStart + nextLine.length);
    }
    return pos;
  };
  const nextStart = Math.max(0, Math.min(nextValue.length, adjustOffset(selectionStart)));
  const nextEnd = Math.max(nextStart, Math.min(nextValue.length, adjustOffset(selectionEnd)));
  return { value: nextValue, selectionStart: nextStart, selectionEnd: nextEnd };
}

export const toggleSectionLtrAtCursor = toggleSectionDirectionAtCursor;

/**
 * Detects whether an editor draft should edit and render right-to-left (Hebrew)
 * or left-to-right. Ignores placeholder defaults ("Original"), chord-only rows,
 * tablature lines, and Latin section header names so Hebrew songs flip to RTL
 * immediately without waiting for Hebrew text to outnumber English scaffolding.
 */
export function draftDirection(
  draft: Pick<SongDraft, 'title' | 'artist' | 'body'>,
): SectionDirection {
  const title = draft.title.trim();
  const artist = draft.artist.trim();
  const artistText = artist.toLowerCase() === 'original' ? '' : artist;
  let hebrew = 0;
  let latin = 0;
  const countText = (text: string, includeLatin = true) => {
    hebrew += text.match(/[\u0590-\u05ff]/g)?.length ?? 0;
    if (includeLatin) latin += text.match(/[a-z]/gi)?.length ?? 0;
  };
  countText(title, true);
  countText(artistText, true);

  for (const rawLine of draft.body.replaceAll('\r', '').split('\n')) {
    const trimmed = rawLine.trim();
    if (!trimmed) continue;
    const header = parseSectionHeader(trimmed);
    if (header && !isChordToken(header.name)) {
      countText(header.name, false);
      continue;
    }
    if (isTabStaffLine(rawLine) || isChordOnlyLine(rawLine)) continue;
    const inline = parseInlineChordLine(rawLine);
    if (inline) {
      countText(inline.lyrics, true);
      continue;
    }
    countText(rawLine, true);
  }

  return hebrew > latin ? 'rtl' : 'ltr';
}

function placeChordOnLine(line: string, column: number, token: string): string {
  const targetCol = Math.max(0, column);
  if (targetCol >= line.length) {
    const pad = targetCol - line.length;
    const needsSpace = line.length > 0 && !line.endsWith(' ') && pad === 0;
    return `${line}${' '.repeat(needsSpace ? 1 : pad)}${token}`;
  }
  const before = line.slice(0, targetCol);
  const after = line.slice(targetCol);
  const prefixSpace = before.length > 0 && !before.endsWith(' ') ? ' ' : '';
  const suffixSpace = after.length > 0 && !after.startsWith(' ') ? ' ' : '';
  return `${before}${prefixSpace}${token}${suffixSpace}${after}`;
}

function placeChordOnRtlLine(
  line: string,
  targetCol: number,
  token: string,
  lyricLength: number,
): string {
  const col = Math.max(0, targetCol);
  const width = Math.max(line.length, lyricLength, col + token.length);
  const chars = [...line.padEnd(width, ' ')];
  const leftClear = col === 0 || chars[col - 1] === ' ';
  const rightClear = col + token.length >= width || chars[col + token.length] === ' ';
  let slotClear = leftClear && rightClear;
  for (let offset = 0; slotClear && offset < token.length; offset += 1) {
    if (chars[col + offset] !== ' ') slotClear = false;
  }
  if (slotClear) {
    for (let offset = 0; offset < token.length; offset += 1) {
      chars[col + offset] = token[offset];
    }
    return chars.join('');
  }
  return placeChordOnLine(line.trimEnd(), col, token);
}

/**
 * Inserts a chord token in chord-over-lyrics format at the cursor.
 * Places the chord on the chord line directly above the current lyric column,
 * or directly at the cursor when already editing a blank or chord-only line.
 * When `options.rtl` is true, mirrors the cursor column against the lyric line
 * length so the chord aligns over the Hebrew character in both the right-aligned
 * editor and the RTL song reader.
 */
export function insertChordAtCursor(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  chord: string,
  options: { rtl?: boolean } = {},
): TextEditResult {
  const token = chord.trim();
  if (!token) return { value, selectionStart, selectionEnd };

  const lineStart = value.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const lineEndIndex = value.indexOf('\n', selectionStart);
  const lineEnd = lineEndIndex === -1 ? value.length : lineEndIndex;
  const currentLine = value.slice(lineStart, lineEnd);
  const column = selectionStart - lineStart;

  if (!currentLine.trim() || isChordOnlyLine(currentLine)) {
    const before = value.slice(0, selectionStart);
    const after = value.slice(selectionEnd);
    const leadingSpace = before.length > lineStart && !before.endsWith(' ') ? ' ' : '';
    const trailingSpace = after.length === 0 || after.startsWith('\n') || !after.startsWith(' ') ? ' ' : '';
    const snippet = `${leadingSpace}${token}${trailingSpace}`;
    const nextValue = `${before}${snippet}${after}`;
    const caret = before.length + snippet.length;
    return { value: nextValue, selectionStart: caret, selectionEnd: caret };
  }

  const rtl = Boolean(options.rtl);
  const targetCol = rtl ? Math.max(0, currentLine.length - column - token.length) : column;

  if (lineStart > 0) {
    const prevEnd = lineStart - 1;
    const prevStart = value.lastIndexOf('\n', Math.max(0, prevEnd - 1)) + 1;
    const prevLine = value.slice(prevStart, prevEnd);
    if (isChordOnlyLine(prevLine)) {
      const updatedPrev = rtl
        ? placeChordOnRtlLine(prevLine, targetCol, token, currentLine.length)
        : placeChordOnLine(prevLine, targetCol, token);
      const delta = updatedPrev.length - prevLine.length;
      const nextValue = `${value.slice(0, prevStart)}${updatedPrev}${value.slice(prevEnd)}`;
      return {
        value: nextValue,
        selectionStart: selectionStart + delta,
        selectionEnd: selectionEnd + delta,
      };
    }
  }

  const trailingSpaces = rtl ? Math.max(0, currentLine.length - targetCol - token.length) : 0;
  const chordRow = `${' '.repeat(targetCol)}${token}${' '.repeat(trailingSpaces)}\n`;
  const nextValue = `${value.slice(0, lineStart)}${chordRow}${value.slice(lineStart)}`;
  return {
    value: nextValue,
    selectionStart: selectionStart + chordRow.length,
    selectionEnd: selectionEnd + chordRow.length,
  };
}

/** Inserts a tablature block matching the active tuning on clean line boundaries and focuses the first string. */
export function insertTabBlockAtCursor(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  tuning?: string,
): TextEditResult {
  const template = buildTabBlockTemplate(tuning);
  const before = value.slice(0, selectionStart);
  const after = value.slice(selectionEnd);
  let prefix = '';
  if (before.length > 0) {
    if (before.endsWith('\n\n')) prefix = '';
    else if (before.endsWith('\n')) prefix = '\n';
    else prefix = '\n\n';
  }
  const suffix = after.length === 0 ? '\n' : after.startsWith('\n') ? '' : '\n\n';
  const nextValue = `${before}${prefix}${template}${suffix}${after}`;
  const firstPipeOffset = template.indexOf('|') + 1;
  const caret = before.length + prefix.length + firstPipeOffset;
  return { value: nextValue, selectionStart: caret, selectionEnd: caret };
}

/**
 * Rewrites string-label prefixes of existing 4–8 string tablature blocks to
 * match `tuning` (high-to-low, padded to a consistent width) while preserving
 * all fret marks, dashes, spacing, non-tab lines, cursor/selection positions,
 * and any blocks whose string count differs from the tuning.
 */
export function relabelTabBlocksForTuning(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  tuning?: string,
): TextEditResult {
  const targetLabels = tabLabelsForTuning(tuning);
  if (targetLabels.length < 4 || targetLabels.length > 8 || !value) {
    return { value, selectionStart, selectionEnd };
  }

  const paddedLabels = padTabLabels(targetLabels);
  const lines = value.split('\n');
  const lineStarts: number[] = new Array(lines.length);
  let cursor = 0;
  for (let index = 0; index < lines.length; index += 1) {
    lineStarts[index] = cursor;
    cursor += lines[index].length + 1;
  }

  const output = lines.slice();
  const edits: PrefixEdit[] = [];

  let index = 0;
  while (index < lines.length) {
    if (!isTabStaffLine(lines[index])) {
      index += 1;
      continue;
    }
    let end = index;
    const blockLabels: string[] = [];
    while (end < lines.length && isTabStaffLine(lines[end])) {
      const match = lines[end].match(TAB_LINE_PREFIX_PATTERN);
      if (!match) break;
      blockLabels.push(match[2]);
      end += 1;
    }

    const staffSize = detectTabBlockStaffSize(blockLabels);
    if (staffSize === paddedLabels.length) {
      for (let lineIndex = index; lineIndex < end; lineIndex += 1) {
        const line = lines[lineIndex];
        const match = line.match(TAB_LINE_PREFIX_PATTERN);
        if (!match) continue;
        const indent = match[1];
        const rest = match[3];
        const nextLabel = paddedLabels[(lineIndex - index) % staffSize];
        const nextLine = `${indent}${nextLabel}${rest}`;
        if (nextLine === line) continue;

        const oldPrefixEnd = line.length - rest.length;
        const editStart = lineStarts[lineIndex] + indent.length;
        const editOldEnd = lineStarts[lineIndex] + oldPrefixEnd;
        edits.push({
          start: editStart,
          oldEnd: editOldEnd,
          newLen: nextLabel.length,
        });
        output[lineIndex] = nextLine;
      }
    }

    index = end > index ? end : index + 1;
  }

  if (edits.length === 0) {
    return { value, selectionStart, selectionEnd };
  }

  const nextValue = output.join('\n');
  const clamp = (pos: number) => Math.max(0, Math.min(nextValue.length, pos));
  const nextStart = clamp(mapSelectionOffset(selectionStart, edits));
  const nextEnd = Math.max(nextStart, clamp(mapSelectionOffset(selectionEnd, edits)));
  return {
    value: nextValue,
    selectionStart: nextStart,
    selectionEnd: nextEnd,
  };
}

/** Handles Tab / Shift+Tab inside the monospace textarea without losing focus. */
export function applyTabKeyToEditor(
  value: string,
  selectionStart: number,
  selectionEnd: number,
  shiftKey: boolean,
  indent = '  ',
): TextEditResult {
  if (!shiftKey && selectionStart === selectionEnd) {
    const nextValue = `${value.slice(0, selectionStart)}${indent}${value.slice(selectionEnd)}`;
    const caret = selectionStart + indent.length;
    return { value: nextValue, selectionStart: caret, selectionEnd: caret };
  }

  const blockStart = value.lastIndexOf('\n', Math.max(0, selectionStart - 1)) + 1;
  const endSearchFrom = selectionEnd > selectionStart && value[selectionEnd - 1] === '\n'
    ? selectionEnd - 1
    : selectionEnd;
  const blockEndIndex = value.indexOf('\n', endSearchFrom);
  const blockEnd = blockEndIndex === -1 ? value.length : blockEndIndex;
  const lines = value.slice(blockStart, blockEnd).split('\n');

  let firstLineDelta = 0;
  let totalDelta = 0;
  const transformed = lines.map((line, index) => {
    if (!shiftKey) {
      if (index === 0) firstLineDelta = indent.length;
      totalDelta += indent.length;
      return `${indent}${line}`;
    }
    const match = line.match(/^(?: {1,2}|\t)/);
    if (!match) return line;
    const removed = match[0].length;
    if (index === 0) firstLineDelta = -removed;
    totalDelta -= removed;
    return line.slice(removed);
  });

  const nextValue = `${value.slice(0, blockStart)}${transformed.join('\n')}${value.slice(blockEnd)}`;
  const nextStart = Math.max(blockStart, selectionStart + firstLineDelta);
  const nextEnd = Math.max(nextStart, selectionEnd + totalDelta);
  return { value: nextValue, selectionStart: nextStart, selectionEnd: nextEnd };
}

/** Validates song draft metadata and parsed body before saving a draft or saving to library. */
export function validateSongDraft(draft: SongDraft, mode: SongStatus = 'published'): DraftValidationErrors {
  const errors: DraftValidationErrors = {};
  const title = draft.title.trim();
  if (mode === 'published') {
    if (!title) errors.title = 'Enter a song title.';
    else if (title.length > 200) errors.title = 'Title must be 200 characters or fewer.';

    const sections = parseSongEditorBody(draft.body);
    if (!draft.body.trim() || sections.length === 0) {
      errors.body = 'Add lyrics, chords, or tabs for your song.';
    }
  } else {
    if (title.length > 200) errors.title = 'Title must be 200 characters or fewer.';
    if (!title && !draft.body.trim()) {
      errors.title = 'Add a title or song content before saving a draft.';
    }
  }

  if (draft.bpm.trim()) {
    const parsedBpm = Number(draft.bpm.trim());
    if (!Number.isInteger(parsedBpm) || parsedBpm < 30 || parsedBpm > 300) {
      errors.bpm = 'BPM must be a whole number between 30 and 300.';
    }
  }

  if (draft.capo.trim()) {
    const parsedCapo = Number(draft.capo.trim());
    if (!Number.isInteger(parsedCapo) || parsedCapo < CAPO_MIN || parsedCapo > CAPO_MAX) {
      errors.capo = `Capo must be between ${CAPO_MIN} and ${CAPO_MAX}.`;
    }
  }

  return errors;
}

/** Builds a validated API payload from the current editor draft. */
export function buildCreateSongInput(draft: SongDraft, status: SongStatus = 'published'): CreateSongInput {
  const sections = parseSongEditorBody(draft.body);
  const title = draft.title.trim();
  const rawArtist = draft.artist.trim();
  const artist = status === 'draft' ? rawArtist : (rawArtist || 'Original');
  const tonality = draft.tonality.trim() || undefined;
  const tuning = draft.tuning.trim() || undefined;
  const parsedCapo = draft.capo.trim() ? Number(draft.capo.trim()) : 0;
  const capo = Number.isInteger(parsedCapo) && parsedCapo > 0 && parsedCapo <= CAPO_MAX ? parsedCapo : undefined;
  const parsedBpm = draft.bpm.trim() ? Number(draft.bpm.trim()) : undefined;
  const bpm = parsedBpm !== undefined && Number.isInteger(parsedBpm) && parsedBpm >= 30 && parsedBpm <= 300 ? parsedBpm : undefined;
  const hasTab = sections.some((section) => section.lines.some((line) => line.type === 'tab'));
  const hasLyricsOrChords = sections.some((section) =>
    section.lines.some((line) => line.type === 'lyrics' || line.type === 'chords'),
  );
  const direction = draftDirection(draft);

  return {
    title,
    artist,
    ...(tonality ? { tonality } : {}),
    ...(capo ? { capo } : {}),
    ...(bpm ? { bpm } : {}),
    ...(tuning ? { tuning } : {}),
    type: hasTab && !hasLyricsOrChords ? 'Tab' : 'Chords',
    source_font: direction === 'rtl' ? 'cousine' : 'roboto-mono',
    status,
    ...(draft.body ? { raw_content: draft.body } : {}),
    ...(draft.coverImage ? { album_cover_url: draft.coverImage } : {}),
    ...(draft.strummings?.length ? { strummings: draft.strummings } : {}),
    sections,
  };
}

const PROVIDER_MARKUP_PATTERN = /\[\/?(?:ch|tab)\]/;

function chordRowText(chords: NonNullable<Line['chords']>): string {
  const width = Math.max(0, ...chords.map((chord) => chord.position + chord.chord.length));
  const chars = [...' '.repeat(width)];
  for (const chord of chords) {
    for (let index = 0; index < chord.chord.length; index += 1) {
      chars[chord.position + index] = chord.chord[index];
    }
  }
  return chars.join('').trimEnd();
}

function editorLineText(line: Line): string[] {
  if (line.type === 'empty') return [''];
  if (line.type === 'tab') {
    const rows: string[] = [];
    if (line.chords?.length) rows.push(chordRowText(line.chords));
    if (line.lyrics?.placement === 'above' && line.lyrics.text.trim()) rows.push(line.lyrics.text);
    rows.push(...(line.lines ?? (line.text ? [line.text] : [])));
    if (line.repeat) rows.push(line.repeat);
    if (line.lyrics?.placement === 'below' && line.lyrics.text.trim()) rows.push(line.lyrics.text);
    return rows;
  }
  const rows: string[] = [];
  if (line.chords?.length) rows.push(chordRowText(line.chords));
  if (line.text !== undefined) rows.push(line.text);
  else if (line.lines?.length) rows.push(...line.lines);
  return rows;
}

/**
 * Reconstructs editor body text for a song. Editor-authored raw_content is
 * kept verbatim (with any missing ` ->` / ` <-` direction markers restored from
 * `section.direction` or legacy `section.ltr`); provider markup in raw_content
 * (e.g. UG [ch]/[tab] tags) is not editor format, so those songs are rebuilt
 * from parsed sections as [Section] / [Section ->] / [Section <-] headers,
 * chord-over-lyrics rows, and ASCII tab blocks.
 */
export function editorBodyFromSong(song: Song): string {
  const raw = typeof song.raw_content === 'string' ? song.raw_content : undefined;
  if (raw !== undefined && !PROVIDER_MARKUP_PATTERN.test(raw)) {
    return applySectionDirectionMarkersToRaw(raw, song.sections ?? []);
  }
  const sections = resolveSongSections(song);
  if (sections.length) {
    return sections
      .map((section, index) => {
        const bodyLines = section.lines.flatMap(editorLineText);
        if (isInfoSection(section, index, sections) || !section.name.trim()) {
          return bodyLines.join('\n');
        }
        return [formatSectionHeader(section.name, sectionDirection(section)), ...bodyLines].join('\n');
      })
      .join('\n\n');
  }
  return raw ?? editableSongText(song);
}

/** Converts a stored user song or draft back into editable form fields. */
export function draftFromSong(song: Song): SongDraft {
  const body = editorBodyFromSong(song);
  return {
    ...(song.id ? { id: song.id } : {}),
    title: song.title ?? '',
    artist: song.artist ?? '',
    tonality: song.tonality ?? '',
    capo: song.capo != null && song.capo > 0 ? String(song.capo) : '',
    bpm: song.bpm != null ? String(song.bpm) : '',
    tuning: song.tuning ?? '',
    body,
    ...(song.album_cover_url?.startsWith('data:image/') ? { coverImage: song.album_cover_url } : {}),
    ...(song.strummings?.length ? { strummings: song.strummings.map((pattern) => ({ ...pattern, measures: [...pattern.measures] })) } : {}),
  };
}

/**
 * Builds the personal-version Song saved for a catalog song from editor
 * fields, preserving source identity and attachments (cover, strumming
 * patterns, chord shapes, other versions). raw_content stores the exact
 * editor body so reopening the editor restores it verbatim.
 */
export function buildPersonalVersionSong(source: Song, draft: SongDraft): Song {
  const input = buildCreateSongInput(draft, 'published');
  const { status: _status, ...fields } = input;
  return {
    ...source,
    ...fields,
    id: source.id,
    artist: draft.artist.trim() || source.artist,
    tonality: fields.tonality,
    capo: fields.capo,
    bpm: fields.bpm,
    tuning: fields.tuning,
    user_owned: source.user_owned,
    status: source.status,
    raw_content: draft.body,
    album_cover_url: input.album_cover_url ?? source.album_cover_url,
    strummings: input.strummings ?? source.strummings,
    sections: input.sections,
  };
}

/** Compares two drafts for equality across all persisted fields. */
export function draftsEqual(left: SongDraft, right: SongDraft): boolean {
  return (
    (left.id ?? '') === (right.id ?? '') &&
    left.title === right.title &&
    left.artist === right.artist &&
    left.tonality === right.tonality &&
    left.capo === right.capo &&
    left.bpm === right.bpm &&
    left.tuning === right.tuning &&
    left.body === right.body &&
    (left.coverImage ?? '') === (right.coverImage ?? '') &&
    JSON.stringify(left.strummings ?? []) === JSON.stringify(right.strummings ?? [])
  );
}

/** Builds a live preview Song object rendered directly by the shared SongLines reader. */
export function buildPreviewSong(draft: SongDraft): Song {
  const sections = parseSongEditorBody(draft.body);
  const title = draft.title.trim() || 'Untitled song';
  const artist = draft.artist.trim() || 'Original';
  const tonality = draft.tonality.trim() || undefined;
  const tuning = draft.tuning.trim() || undefined;
  const parsedCapo = draft.capo.trim() ? Number(draft.capo.trim()) : 0;
  const capo = Number.isInteger(parsedCapo) && parsedCapo > 0 && parsedCapo <= CAPO_MAX ? parsedCapo : undefined;
  const parsedBpm = draft.bpm.trim() ? Number(draft.bpm.trim()) : undefined;
  const bpm = parsedBpm !== undefined && Number.isInteger(parsedBpm) && parsedBpm >= 30 && parsedBpm <= 300 ? parsedBpm : undefined;
  const direction = draftDirection(draft);

  return {
    id: DRAFT_PREVIEW_SONG_ID,
    title,
    artist,
    tonality,
    capo,
    bpm,
    tuning,
    source_font: direction === 'rtl' ? 'cousine' : 'roboto-mono',
    ...(draft.coverImage ? { album_cover_url: draft.coverImage } : {}),
    ...(draft.strummings?.length ? { strummings: draft.strummings } : {}),
    sections,
  };
}

/**
 * Builds a complete Song object from the current editor draft so it can be
 * opened directly in the full SongPage reader (even before saving).
 */
export function buildDraftReaderSong(draft: SongDraft, sourceSong?: Song): Song {
  const sections = parseSongEditorBody(draft.body);
  const title = draft.title.trim() || 'Untitled draft';
  const artist = draft.artist.trim() || 'Original';
  const tonality = draft.tonality.trim() || undefined;
  const tuning = draft.tuning.trim() || undefined;
  const parsedCapo = draft.capo.trim() ? Number(draft.capo.trim()) : 0;
  const capo = Number.isInteger(parsedCapo) && parsedCapo > 0 && parsedCapo <= CAPO_MAX ? parsedCapo : undefined;
  const parsedBpm = draft.bpm.trim() ? Number(draft.bpm.trim()) : undefined;
  const bpm = parsedBpm !== undefined && Number.isInteger(parsedBpm) && parsedBpm >= 30 && parsedBpm <= 300 ? parsedBpm : undefined;
  const hasTab = sections.some((section) => section.lines.some((line) => line.type === 'tab'));
  const hasLyricsOrChords = sections.some((section) =>
    section.lines.some((line) => line.type === 'lyrics' || line.type === 'chords'),
  );
  const id = draft.id?.trim() || DRAFT_PREVIEW_SONG_ID;
  const direction = draftDirection(draft);

  return {
    ...(draft.strummings?.length ? { strummings: draft.strummings } : sourceSong?.strummings ? { strummings: sourceSong.strummings } : {}),
    ...(sourceSong?.chord_shapes ? { chord_shapes: sourceSong.chord_shapes } : {}),
    ...(draft.coverImage ? { album_cover_url: draft.coverImage } : sourceSong?.album_cover_url ? { album_cover_url: sourceSong.album_cover_url } : {}),
    ...(sourceSong?.created_at ? { created_at: sourceSong.created_at } : {}),
    ...(sourceSong?.updated_at ? { updated_at: sourceSong.updated_at } : {}),
    id,
    title,
    artist,
    ...(tonality ? { tonality } : {}),
    ...(capo ? { capo } : {}),
    ...(bpm ? { bpm } : {}),
    ...(tuning ? { tuning } : {}),
    type: hasTab && !hasLyricsOrChords ? 'Tab' : 'Chords',
    source_font: direction === 'rtl' ? 'cousine' : 'roboto-mono',
    user_owned: true,
    status: 'draft',
    ...(draft.body ? { raw_content: draft.body } : {}),
    sections,
  };
}

/**
 * Normalizes a saved draft for the full SongPage reader, filling display
 * fallbacks for blank title/artist and parsing sections from raw_content if needed.
 */
export function prepareSavedDraftForReader(song: Song): Song {
  const sections =
    song.sections && song.sections.length > 0
      ? song.sections
      : typeof song.raw_content === 'string' && song.raw_content.trim()
        ? parseSongEditorBody(song.raw_content)
        : song.sections ?? [];
  const title = song.title?.trim() || 'Untitled draft';
  const artist = song.artist?.trim() || 'Original';
  const direction = songDirection({ ...song, title, artist, sections });

  return {
    ...song,
    title,
    artist,
    sections,
    source_font: song.source_font ?? (direction === 'rtl' ? 'cousine' : 'roboto-mono'),
    user_owned: true,
    status: 'draft',
  };
}

/** Returns true when every field in a song draft is blank. */
export function isDraftEmpty(draft: SongDraft): boolean {
  return !(
    draft.title.trim() ||
    draft.artist.trim() ||
    draft.tonality.trim() ||
    draft.capo.trim() ||
    draft.bpm.trim() ||
    draft.tuning.trim() ||
    draft.body.trim() ||
    draft.coverImage ||
    (draft.strummings?.length ?? 0) > 0
  );
}

type DraftStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

function defaultStorage(): DraftStorage | undefined {
  return typeof localStorage === 'undefined' ? undefined : localStorage;
}

/** Restores the locally autosaved draft when present and valid. */
export function loadCreateSongDraft(storage: DraftStorage | undefined = defaultStorage()): SongDraft | null {
  try {
    const raw = storage?.getItem(CREATE_SONG_DRAFT_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<SongDraft> | null;
    if (!parsed || typeof parsed !== 'object') return null;
    const id = typeof parsed.id === 'string' && parsed.id.trim() ? parsed.id.trim() : undefined;
    const draft: SongDraft = {
      ...(id ? { id } : {}),
      title: typeof parsed.title === 'string' ? parsed.title : '',
      artist: typeof parsed.artist === 'string' ? parsed.artist : '',
      tonality: typeof parsed.tonality === 'string' ? parsed.tonality : '',
      capo: typeof parsed.capo === 'string' ? parsed.capo : '',
      bpm: typeof parsed.bpm === 'string' ? parsed.bpm : '',
      tuning: typeof parsed.tuning === 'string' ? parsed.tuning : '',
      body: typeof parsed.body === 'string' ? parsed.body : '',
      ...(typeof parsed.coverImage === 'string' && parsed.coverImage.startsWith('data:image/')
        ? { coverImage: parsed.coverImage }
        : {}),
      ...(Array.isArray(parsed.strummings) && parsed.strummings.length ? { strummings: parsed.strummings } : {}),
    };
    return isDraftEmpty(draft) ? null : draft;
  } catch {
    return null;
  }
}

/** Persists a non-empty draft locally, or removes the key when the draft is cleared. */
export function saveCreateSongDraft(draft: SongDraft, storage: DraftStorage | undefined = defaultStorage()): void {
  try {
    if (isDraftEmpty(draft)) {
      storage?.removeItem(CREATE_SONG_DRAFT_KEY);
      return;
    }
    storage?.setItem(CREATE_SONG_DRAFT_KEY, JSON.stringify(draft));
  } catch {
    /* Ignore browser quota or private-browsing storage errors. */
  }
}

/** Clears any locally stored song editor draft. */
export function clearCreateSongDraft(storage: DraftStorage | undefined = defaultStorage()): void {
  try {
    storage?.removeItem(CREATE_SONG_DRAFT_KEY);
  } catch {
    /* Ignore storage errors. */
  }
}
