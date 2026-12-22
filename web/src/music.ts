/**
 * Musical pitch, key, tuning, chord recognition, transposition, and shape-name
 * canonicalization helpers shared by the song reader, editor, and tuner.
 */
import type { Instrument } from './types';

const SHARPS = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const FLAT_NAMES = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const ENHARMONICS: Record<string, string> = {
  Db: 'C#', Eb: 'D#', Gb: 'F#', Ab: 'G#', Bb: 'A#', Cb: 'B', Fb: 'E', 'E#': 'F', 'B#': 'C',
};
const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 10];

const CHORD_ROOT = '[A-G](?:#|b|♯|♭)?';
const CHORD_DEGREE = '(?:6\\/9|13|11|9|7|6|5|4|2)';
const CHORD_ALT = '(?:[#b♯♭+-](?:13|11|9|5))';
const CHORD_PAREN_ITEM =
  '(?:add[#b♯♭+-]?(?:13|11|9|6|4|2)|sus[24]?|no[35]|[Mm]aj(?:13|11|9|7)|M(?:13|11|9|7)|Δ(?:13|11|9|7)?|[#b♯♭+-](?:13|11|9|5)|(?:13|11|9))';
const CHORD_PAREN = `\\(${CHORD_PAREN_ITEM}(?:,${CHORD_PAREN_ITEM})*\\)`;
const CHORD_STANDALONE_MODIFIER = `(?:sus[24]?|add[#b♯♭+-]?(?:13|11|9|6|4|2)|${CHORD_PAREN})`;
const CHORD_MODIFIER = `(?:sus[24]?|add[#b♯♭+-]?(?:13|11|9|6|4|2)|${CHORD_ALT}|${CHORD_PAREN})`;
const CHORD_QUALITY = [
  'ø7?',
  '(?:dim(?:7|[Mm]aj7|M7)?|°7?|o7)',
  '(?:aug(?:13|11|9|7|[Mm]aj7|M7)?|\\+(?:13|11|9|7|5|[Mm]aj7|M7)?)',
  '(?:(?:min|m)(?:[Mm]aj|M|Δ)(?:13|11|9|7))',
  '(?:[Mm]aj(?:13|11|9|7)?|M(?:13|11|9|7)|Δ(?:13|11|9|7)?)',
  `(?:(?:min|m)${CHORD_DEGREE}?)`,
  '(?:6\\/9|7alt|13|11|9|7|6|5|4|2)',
].join('|');

/**
 * Matches well-established chord symbols (major/minor, half-diminished, dim/°/o7,
 * aug/+, sus, add, mMaj7, altered extensions, slash chords, and `N.C.`) while
 * rejecting ordinary lyric words such as Do, Go, AM, FM, or bare hyphenated tokens.
 */
export const CHORD_TOKEN_PATTERN = new RegExp(
  `^(?:N\\.C\\.|${CHORD_ROOT}(?:(?:${CHORD_QUALITY})${CHORD_MODIFIER}*|${CHORD_STANDALONE_MODIFIER}*)(?:\\/${CHORD_ROOT})?)$`,
);

/** Returns true when a whitespace-free token is a recognized chord symbol. */
export function isChordToken(value: string): boolean {
  const trimmed = value.trim();
  return Boolean(trimmed) && CHORD_TOKEN_PATTERN.test(trimmed);
}

/**
 * Normalizes equivalent chord spellings to the canonical catalog shape name
 * (e.g. `F#m7-5`, `F#m7♭5`, `F#ø7`, `F#ø` -> `F#m7b5`; `C°7`, `Co7` -> `Cdim7`;
 * `C+` -> `Caug`; `G7+5` -> `G7#5`; `CmM7`, `Cm(maj7)` -> `CmMaj7`) while
 * preserving slash bass notes and `6/9` extensions.
 */
export function canonicalChordShapeName(chord: string): string {
  const trimmed = chord.trim().replace(/\s+/g, '');
  if (!trimmed || trimmed === 'N.C.') return trimmed;

  const slashMatch = trimmed.match(/^(.*)\/([A-Ga-g](?:#|b|♯|♭)?)$/);
  const main = slashMatch ? slashMatch[1] : trimmed;
  const rawBass = slashMatch ? slashMatch[2] : '';
  const bass = rawBass
    ? `${rawBass[0].toUpperCase()}${rawBass.slice(1).replace(/♯/g, '#').replace(/♭/g, 'b')}`
    : '';

  const rootMatch = main.match(/^([A-Ga-g](?:#|b|♯|♭)?)(.*)$/);
  if (!rootMatch) return trimmed;

  const rawRoot = rootMatch[1];
  const root = `${rawRoot[0].toUpperCase()}${rawRoot.slice(1).replace(/♯/g, '#').replace(/♭/g, 'b')}`;
  let suffix = rootMatch[2].replace(/♯/g, '#').replace(/♭/g, 'b');

  if (/^ø7?$/.test(suffix)) {
    suffix = 'm7b5';
  } else if (suffix === '°') {
    suffix = 'dim';
  } else if (suffix === '°7' || suffix === 'o7') {
    suffix = 'dim7';
  } else if (/^\+(?:13|11|9|7|5|[Mm]aj7|M7)?$/.test(suffix)) {
    const ext = suffix.slice(1);
    if (!ext || ext === '5') {
      suffix = 'aug';
    } else if (/^(?:[Mm]aj|M)7$/.test(ext)) {
      suffix = 'augMaj7';
    } else {
      suffix = `aug${ext}`;
    }
  } else {
    suffix = suffix.replace(/^min/, 'm');
    suffix = suffix.replace(
      /^m\((?:[Mm]aj|M|Δ)(13|11|9|7)?\)/,
      (_, deg: string | undefined) => `mMaj${deg || '7'}`,
    );
    suffix = suffix.replace(/^m(?:[Mm]aj|M|Δ)(13|11|9|7)/, 'mMaj$1');
    suffix = suffix.replace(/^Δ(13|11|9|7)?/, (_, deg: string | undefined) => `maj${deg || '7'}`);
    suffix = suffix.replace(/^(?:[Mm]aj|M)(13|11|9|7)/, 'maj$1');
    suffix = suffix.replace(/^Maj$/, 'maj');
    suffix = suffix.replace(/^dim(?:[Mm]aj|M)7/, 'dimMaj7');
    suffix = suffix.replace(/\((add[#b+-]?(?:13|11|9|6|4|2)|sus[24]?)\)/g, '$1');
    let previous = '';
    while (previous !== suffix) {
      previous = suffix;
      suffix = suffix.replace(/([^\s])\(([#b+-](?:13|11|9|5))\)/, '$1$2');
    }
    suffix = suffix.replace(/-(13|9|5)/g, 'b$1').replace(/\+(11|9|5)/g, '#$1');
  }

  return bass ? `${root}${suffix}/${bass}` : `${root}${suffix}`;
}

/** Returns the seven notes in a major or minor key while respecting flat key spelling. */
export function notesInKey(key: string): string[] {
  const match = key.trim().match(/^([A-G](?:#|b|♯|♭)?)(?:\s*(major|maj|minor|min|m))?/i);
  if (!match) return [];
  const root = `${match[1][0].toUpperCase()}${match[1].slice(1).replace('♯', '#').replace('♭', 'b')}`;
  const index = SHARPS.indexOf(ENHARMONICS[root] || root);
  if (index < 0) return [];
  const minor = ['m', 'min', 'minor'].includes((match[2] ?? '').toLowerCase());
  const letters = ['C', 'D', 'E', 'F', 'G', 'A', 'B'];
  const naturalPitches: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  const rootLetter = letters.indexOf(root[0]);
  return (minor ? MINOR_INTERVALS : MAJOR_INTERVALS).map((interval, degree) => {
    const letter = letters[(rootLetter + degree) % letters.length];
    const target = (index + interval) % 12;
    let accidental = (target - naturalPitches[letter] + 12) % 12;
    if (accidental > 6) accidental -= 12;
    return `${letter}${accidental === 2 ? '##' : accidental === 1 ? '#' : accidental === -1 ? 'b' : accidental === -2 ? 'bb' : ''}`;
  });
}

const TUNING_NOTES: Record<string, string[]> = {
  standard: ['E', 'A', 'D', 'G', 'B', 'E'],
  'half-step down': ['Eb', 'Ab', 'Db', 'Gb', 'Bb', 'Eb'],
  'whole-step down': ['D', 'G', 'C', 'F', 'A', 'D'],
  'd tuning': ['D', 'G', 'C', 'F', 'A', 'D'],
  'c# tuning': ['C#', 'F#', 'B', 'E', 'G#', 'C#'],
  'c tuning': ['C', 'F', 'Bb', 'Eb', 'G', 'C'],
  'b tuning': ['B', 'E', 'A', 'D', 'F#', 'B'],
  'a tuning': ['A', 'D', 'G', 'C', 'E', 'A'],
  'drop d': ['D', 'A', 'D', 'G', 'B', 'E'],
  'drop db': ['Db', 'Ab', 'Db', 'Gb', 'Bb', 'Eb'],
  'drop c': ['C', 'G', 'C', 'F', 'A', 'D'],
  'drop b': ['B', 'F#', 'B', 'E', 'G#', 'C#'],
  'drop bb': ['Bb', 'F', 'Bb', 'Eb', 'G', 'C'],
  'drop a': ['A', 'E', 'A', 'D', 'F#', 'B'],
  'open d': ['D', 'A', 'D', 'F#', 'A', 'D'],
  'open e': ['E', 'B', 'E', 'G#', 'B', 'E'],
  'open g': ['D', 'G', 'D', 'G', 'B', 'D'],
  'open c': ['C', 'G', 'C', 'G', 'C', 'E'],
  dadgad: ['D', 'A', 'D', 'G', 'A', 'D'],
  celtic: ['D', 'A', 'D', 'G', 'A', 'D'],
};

const UKULELE_TUNINGS: Record<string, string[]> = {
  standard: ['G', 'C', 'E', 'A'],
  'standard tuning': ['G', 'C', 'E', 'A'],
  gcea: ['G', 'C', 'E', 'A'],
  'high g': ['G', 'C', 'E', 'A'],
  'low g': ['G', 'C', 'E', 'A'],
  'd tuning': ['A', 'D', 'F#', 'B'],
  adfsharpb: ['A', 'D', 'F#', 'B'],
  baritone: ['D', 'G', 'B', 'E'],
  'baritone standard': ['D', 'G', 'B', 'E'],
  dgbe: ['D', 'G', 'B', 'E'],
};

const NOTE_TOKEN_PATTERN = /^[A-Ga-g](?:#|b|♯|♭)?$/;

function normalizePitchToken(token: string): string {
  const clean = token.replace('♯', '#').replace('♭', 'b');
  return `${clean[0].toUpperCase()}${clean.slice(1)}`;
}

function parseDirectTuningTokens(label: string): string[] {
  const tokens = label.trim().split(/[\s,]+/).filter(Boolean);
  if (tokens.length < 4 || tokens.length > 8) return [];
  if (!tokens.every(token => NOTE_TOKEN_PATTERN.test(token))) return [];
  return tokens.map(token => token.replace('♯', '#').replace('♭', 'b'));
}

/** Resolves notes low-to-high for catalog tuning labels, presets, or explicit note sequences. */
export function tuningNotes(tuning: string, instrument: Instrument = 'guitar'): string[] {
  const label = tuning.trim();
  if (!label) return [];
  const normalized = label.toLowerCase().replace(/[^a-z# ]/g, '').replace(/\s+/g, ' ').trim();
  if (instrument === 'ukulele' && UKULELE_TUNINGS[normalized]) return UKULELE_TUNINGS[normalized];
  const direct = parseDirectTuningTokens(label);
  if (direct.length >= 4) return direct.map(normalizePitchToken);
  return TUNING_NOTES[label.toLowerCase()] ?? [];
}

/**
 * Resolves tablature string labels high-to-low (top staff line to bottom) for a tuning
 * preset or explicit note list. Returns an empty array when the tuning cannot be resolved.
 */
export function tabLabelsForTuning(tuning?: string, instrument: Instrument = 'guitar'): string[] {
  const label = tuning?.trim();
  if (!label) return [];

  const direct = parseDirectTuningTokens(label);
  if (direct.length >= 4) {
    const highToLow = direct.slice().reverse();
    const hasLowercaseTop = /^[a-g]/.test(highToLow[0]);
    const sameEdgeLetter =
      highToLow.length >= 6 &&
      highToLow[0][0].toLowerCase() === highToLow[highToLow.length - 1][0].toLowerCase();
    return highToLow.map((token, index) => {
      if (index === 0 && (hasLowercaseTop || sameEdgeLetter)) {
        return `${token[0].toLowerCase()}${token.slice(1)}`;
      }
      return normalizePitchToken(token);
    });
  }

  const notes = tuningNotes(label, instrument);
  if (!notes.length) return [];
  const highToLow = notes.slice().reverse();
  if (instrument === 'guitar' && highToLow.length === 6) {
    return highToLow.map((note, index) =>
      index === 0 ? `${note[0].toLowerCase()}${note.slice(1)}` : note,
    );
  }
  return highToLow;
}
/**
 * Transposes a single chord root or slash bass note by `steps` semitones while
 * preserving chord quality/alteration suffixes and respecting flat spelling.
 */
export function transposePart(part: string, steps: number) {
  return part.replace(/^([A-G](?:#|b|♯|♭)?)/, (_, root: string) => {
    if (steps % 12 === 0) return root;
    const asciiRoot = root.replace('♯', '#').replace('♭', 'b');
    const i = SHARPS.indexOf(ENHARMONICS[asciiRoot] || asciiRoot);
    if (i < 0) return root;
    const names = asciiRoot.includes('b') ? FLAT_NAMES : SHARPS;
    return names[((i + steps) % 12 + 12) % 12];
  });
}
export function transposeChord(chord: string, steps: number) {
  return chord.split('/').map(part => transposePart(part, steps)).join('/');
}

/**
 * Formats a chord symbol for display using its canonical chord spelling
 * (e.g. `F#m7-5`, `F#m7♭5`, `F#ø7`, `F#ø` -> `F#m7b5`; `C°7`, `Co7` -> `Cdim7`;
 * `C+` -> `Caug`; `G7+5` -> `G7#5`; `CmM7`, `Cm(maj7)` -> `CmMaj7`), optionally
 * transposed by `steps` semitones while preserving enharmonic root spelling at 0.
 */
export function displayChordName(chord: string, steps = 0): string {
  const canonical = canonicalChordShapeName(chord);
  return steps === 0 ? canonical : transposeChord(canonical, steps);
}
export function chordPadding(position: number, previousEnd: number) { return Math.max(position, previousEnd + 1); }

export function noteFromFrequency(hz: number) {
  if (!Number.isFinite(hz) || hz < 55 || hz > 1400) return null;
  const midi = Math.round(69 + 12 * Math.log2(hz / 440));
  const names = ['C', 'C#', 'D', 'D#', 'E', 'F', 'F#', 'G', 'G#', 'A', 'A#', 'B'];
  return { name: `${names[(midi % 12 + 12) % 12]}${Math.floor(midi / 12) - 1}`, cents: Math.round(1200 * Math.log2(hz / (440 * 2 ** ((midi - 69) / 12)))) };
}

export function autoCorrelate(buffer: Float32Array, sampleRate: number) {
  let rms = 0; for (const x of buffer) rms += x * x;
  if (Math.sqrt(rms / buffer.length) < .01) return null;
  const limit = Math.min(1600, Math.floor(buffer.length / 2));
  const difference = (offset: number) => { let total = 0; for (let i = 0; i < buffer.length - offset; i++) { const delta = buffer[i] - buffer[i + offset]; total += delta * delta; } return total / (buffer.length - offset); };
  let prior = difference(20);
  for (let offset = 21; offset < limit; offset++) {
    const current = difference(offset), next = difference(offset + 1);
    if (current < prior && current <= next && current < .2) {
      const denominator = prior - 2 * current + next;
      const shift = denominator === 0 ? 0 : .5 * (prior - next) / denominator;
      return sampleRate / (offset + shift);
    }
    prior = current;
  }
  return null;
}
