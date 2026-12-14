import { describe, expect, it } from 'vitest';
import { assetInlineLimit, normalizedBasePath } from '../vite.config';

describe('GitHub Pages base path', () => {
  it('preserves a Pages repository subpath and defaults root hosting to slash', () => {
    expect(normalizedBasePath(undefined)).toBe('/');
    expect(normalizedBasePath('/chords-app-v5/')).toBe('/chords-app-v5/');
  });

  it('keeps the tuner capture script as a fetchable file and leaves other assets to the default limit', () => {
    expect(assetInlineLimit('src/tunerCapture.worklet.js')).toBe(false);
    expect(assetInlineLimit('src/icons.tsx')).toBeUndefined();
  });

  it('rejects paths that would produce broken asset URLs', () => {
    expect(() => normalizedBasePath('chords-app-v5')).toThrow('start and end with a slash');
    expect(() => normalizedBasePath('/chords-app-v5')).toThrow('start and end with a slash');
  });
});
