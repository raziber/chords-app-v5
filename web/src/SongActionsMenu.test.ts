import { describe, expect, it, vi } from 'vitest';
import { lockPageScroll, shouldDismissSongActionsMenu } from './SongActionsMenu';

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


describe('mobile sheet scroll lock', () => {
  it('locks the page at its current position and restores its styles and scroll position', () => {
    const style = { position: '', top: '', left: '', right: '', width: '', overflow: 'auto' };
    const scrollTo = vi.fn();
    const unlock = lockPageScroll({ style } as unknown as HTMLElement, { scrollY: 240, scrollTo });
    expect(style).toMatchObject({ position: 'fixed', top: '-240px', overflow: 'hidden' });
    unlock();
    expect(style).toEqual({ position: '', top: '', left: '', right: '', width: '', overflow: 'auto' });
    expect(scrollTo).toHaveBeenCalledWith(0, 240);
  });
});
