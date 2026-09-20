import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { shouldDismissSongActionsMenu, SongActionsMenu } from './SongActionsMenu';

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

describe('SongActionsMenu', () => {
  it('offers both queue actions on song cards', () => {
    const markup = renderToStaticMarkup(createElement(SongActionsMenu, {
      song: { id: '1', title: 'Song', artist: 'Artist' },
      playlists: [],
      refreshLibrary: () => undefined,
      onError: () => undefined,
      playNext: () => undefined,
      addToQueue: () => undefined,
    }));

    expect(markup).toContain('>Play next</button>');
    expect(markup).toContain('>Add to queue</button>');
  });
});
