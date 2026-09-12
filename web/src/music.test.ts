import { describe, expect, it } from 'vitest'; import { chordPadding, noteFromFrequency, transposeChord } from './music';
describe('transposeChord', () => { it('preserves suffixes and bass notes', () => expect(transposeChord('Bbmaj7/D', 2)).toBe('Cmaj7/E')); it('wraps down', () => expect(transposeChord('C#m7', -2)).toBe('Bm7')); });
describe('chord layout', () => { it('never overlaps prior chord', () => expect(chordPadding(2, 4)).toBe(5)); });
describe('tuner notes', () => { it('maps concert A', () => expect(noteFromFrequency(440)).toMatchObject({ name: 'A4', cents: 0 })); });
