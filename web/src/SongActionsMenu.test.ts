import { describe, expect, it } from 'vitest';
import { shouldDismissSongActionsMenu } from './SongActionsMenu';

describe('song actions menu dismissal', () => {
  it('closes for outside pointer interaction but stays open for inside interaction', () => {
    expect(shouldDismissSongActionsMenu({ type: 'pointerdown', inside: false })).toBe(true);
    expect(shouldDismissSongActionsMenu({ type: 'pointerdown', inside: true })).toBe(false);
  });

  it('closes on Escape but ignores unrelated keys', () => {
    expect(shouldDismissSongActionsMenu({ type: 'keydown', key: 'Escape' })).toBe(true);
    expect(shouldDismissSongActionsMenu({ type: 'keydown', key: 'Enter' })).toBe(false);
  });
});
