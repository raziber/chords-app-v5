import type { Instrument } from './types';

const SHARPS = ['C','C#','D','D#','E','F','F#','G','G#','A','A#','B'];
const FLAT_NAMES = ['C','Db','D','Eb','E','F','Gb','G','Ab','A','Bb','B'];
const FLATS: Record<string, string> = { Db:'C#', Eb:'D#', Gb:'F#', Ab:'G#', Bb:'A#', Cb:'B', Fb:'E' };
const MAJOR_INTERVALS = [0, 2, 4, 5, 7, 9, 11];
const MINOR_INTERVALS = [0, 2, 3, 5, 7, 8, 10];

/** Returns the seven notes in a major or minor key while respecting flat key spelling. */
export function notesInKey(key: string): string[] {
  const match = key.trim().match(/^([A-G](?:#|b)?)(?:\s*(major|maj|minor|min|m))?/i);
  if (!match) return [];
  const root = `${match[1][0].toUpperCase()}${match[1].slice(1)}`;
  const index = SHARPS.indexOf(FLATS[root] || root);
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
export function transposePart(part: string, steps: number) {
  return part.replace(/^([A-G](?:#|b)?)/, (_, root: string) => {
    if (steps % 12 === 0) return root;
    const i = SHARPS.indexOf(FLATS[root] || root);
    if (i < 0) return root;
    const names = root.includes('b') ? FLAT_NAMES : SHARPS;
    return names[(i + steps + 120) % 12];
  });
}
export function transposeChord(chord: string, steps: number) {
  return chord.split('/').map(part => transposePart(part, steps)).join('/');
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
