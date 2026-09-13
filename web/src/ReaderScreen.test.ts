import { describe, expect, it } from 'vitest';
import { safeUltimateGuitarUrl } from './ReaderScreen';

describe('safeUltimateGuitarUrl', () => {
  it('only returns HTTPS Ultimate Guitar source URLs', () => {
    expect(safeUltimateGuitarUrl('https://tabs.ultimate-guitar.com/tab/example-123')).toBe('https://tabs.ultimate-guitar.com/tab/example-123');
    expect(safeUltimateGuitarUrl('http://ultimate-guitar.com/tab/example')).toBeUndefined();
    expect(safeUltimateGuitarUrl('https://evil.example/?ultimate-guitar.com')).toBeUndefined();
  });
});
