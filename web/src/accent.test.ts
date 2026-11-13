import { describe, expect, it } from 'vitest';
import { DEFAULT_ACCENT, loadAccent, readableAccent } from './accent';

describe('accent preference', () => {
  it('loads a valid saved color and falls back for invalid or inaccessible storage', () => {
    expect(loadAccent({ getItem: () => '#abcdef' })).toBe('#abcdef');
    expect(loadAccent({ getItem: () => '#d9b77a' })).toBe(DEFAULT_ACCENT);
    expect(loadAccent({ getItem: () => 'invalid' })).toBe(DEFAULT_ACCENT);
    expect(loadAccent({ getItem: () => { throw new Error('blocked'); } })).toBe(DEFAULT_ACCENT);
  });
  it('preserves light colors and lightens dark selections', () => {
    expect(readableAccent(DEFAULT_ACCENT)).toBe(DEFAULT_ACCENT);
    expect(readableAccent('#000000')).not.toBe('#000000');
    expect(readableAccent('invalid')).toBe(DEFAULT_ACCENT);
  });
});
