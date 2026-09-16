import { describe, expect, it } from 'vitest';
import { keepsLibraryMounted } from './navigation';

describe('reader back navigation', () => {
  it('keeps the library state mounted while reading a song opened from it', () => {
    expect(keepsLibraryMounted('library', 'home')).toBe(true);
    expect(keepsLibraryMounted('reader', 'library')).toBe(true);
  });

  it('does not mount the library behind unrelated screens', () => {
    expect(keepsLibraryMounted('reader', 'home')).toBe(false);
    expect(keepsLibraryMounted('home', 'library')).toBe(false);
  });
});
