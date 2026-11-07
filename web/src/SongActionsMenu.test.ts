import { describe, expect, it, vi } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SongActionsMenu, desktopMenuOffset, lockPageScroll, shouldDismissSheetDrag, shouldDismissSongActionsMenu } from './SongActionsMenu';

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


describe('sheet drag dismissal', () => {
  it('dismisses after a deliberate downward drag and keeps shorter or upward drags open', () => {
    expect(shouldDismissSheetDrag(80)).toBe(true);
    expect(shouldDismissSheetDrag(79)).toBe(false);
    expect(shouldDismissSheetDrag(-20)).toBe(false);
  });
});


describe('song actions trigger', () => {
  it('renders a three-dot icon instead of a replacement character', () => {
    const markup = renderToStaticMarkup(createElement(SongActionsMenu, { song: { id: '1', title: 'Song', artist: 'Artist' }, playlists: [], refreshLibrary: () => {}, onError: () => {}, addToQueue: () => {} }));
    expect(markup.match(/<circle /g)).toHaveLength(3);
    expect(markup).toContain('class="song-actions-trigger"');
    expect(markup).not.toContain('<details');
  });
});

describe('desktop menu placement', () => {
  it('opens to the right when possible and shifts left to stay on screen', () => {
    expect(desktopMenuOffset(400, 250, 1000)).toBe(0);
    expect(desktopMenuOffset(900, 250, 1000)).toBe(-162);
  });
});
