import { describe, expect, it } from 'vitest';
import { accentCssVariables, DEFAULT_ACCENT, loadAccent, readableAccent } from './accent';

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
  it('derives all Ember and legacy accent CSS variables together so accent changes affect real songs', () => {
    const custom = accentCssVariables('#38bdf8');
    expect(custom['--accent']).toBe('#38bdf8');
    expect(custom['--amber-accent']).toBe('#38bdf8');
    expect(custom['--amber-bright']).toBe('#38bdf8');
    expect(custom['--accent-muted']).toContain('#38bdf8');
    expect(custom['--accent-border']).toContain('#38bdf8');
    expect(custom['--accent-surface']).toContain('#38bdf8');

    const defaultVars = accentCssVariables(DEFAULT_ACCENT);
    expect(defaultVars['--accent']).toBe(DEFAULT_ACCENT);
    expect(defaultVars['--amber-accent']).toBe(DEFAULT_ACCENT);
    expect(defaultVars['--amber-bright']).toBe('#f0b86e');
  });
});
