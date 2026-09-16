import { describe, expect, it } from 'vitest';
import { embeddedShapeForChord, safeUltimateGuitarUrl } from './ReaderScreen';
import type { ChordShape } from './types';

describe('safeUltimateGuitarUrl', () => {
  it('only returns HTTPS Ultimate Guitar source URLs', () => {
    expect(safeUltimateGuitarUrl('https://tabs.ultimate-guitar.com/tab/example-123')).toBe('https://tabs.ultimate-guitar.com/tab/example-123');
    expect(safeUltimateGuitarUrl('http://ultimate-guitar.com/tab/example')).toBeUndefined();
    expect(safeUltimateGuitarUrl('https://evil.example/?ultimate-guitar.com')).toBeUndefined();
  });
});

describe('embeddedShapeForChord', () => {
  it('uses the shape for the transposed chord instead of the original chord', () => {
    const cShape = { frets: [-1, 3, 2, 0, 1, 0] } as ChordShape;
    const dShape = { frets: [-1, -1, 0, 2, 3, 2] } as ChordShape;
    const shapes = { C: [cShape], D: [dShape] };

    expect(embeddedShapeForChord(shapes, 'C', 2)).toBe(dShape);
  });

  it('does not reuse an original embedded shape when the transposed shape is absent', () => {
    const cShape = { frets: [-1, 3, 2, 0, 1, 0] } as ChordShape;

    expect(embeddedShapeForChord({ C: [cShape] }, 'C', 2)).toBeUndefined();
  });
});
