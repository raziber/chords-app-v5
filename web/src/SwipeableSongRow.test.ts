import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  dampedSwipeOffset,
  resolveSwipeIntent,
  shouldCommitSwipeQueue,
  SWIPE_LOCK_DISTANCE,
  SWIPE_MAX_OFFSET,
  SWIPE_THRESHOLD,
  SwipeableSongRow,
} from './SwipeableSongRow';

const songCardCss: string = readFileSync(new URL('./song-card.css', import.meta.url), 'utf8');

describe('SwipeableSongRow gesture helpers', () => {
  it('detects horizontal rightward swipe intent without hijacking taps or vertical scrolling', () => {
    expect(resolveSwipeIntent(0, 0)).toBe('undecided');
    expect(resolveSwipeIntent(SWIPE_LOCK_DISTANCE - 1, 2)).toBe('undecided');
    expect(resolveSwipeIntent(2, SWIPE_LOCK_DISTANCE - 1)).toBe('undecided');

    // Clear rightward drag locks horizontal.
    expect(resolveSwipeIntent(14, 2)).toBe('horizontal');
    expect(resolveSwipeIntent(20, -6)).toBe('horizontal');

    // Vertical scroll, diagonal vertical drag, or leftward swipe locks scroll (ignored).
    expect(resolveSwipeIntent(0, 14)).toBe('scroll');
    expect(resolveSwipeIntent(10, 12)).toBe('scroll');
    expect(resolveSwipeIntent(12, 10)).toBe('scroll');
    expect(resolveSwipeIntent(-18, 0)).toBe('scroll');
  });

  it('applies linear drag up to threshold and rubber-band damping past threshold', () => {
    expect(dampedSwipeOffset(-10)).toBe(0);
    expect(dampedSwipeOffset(0)).toBe(0);
    expect(dampedSwipeOffset(40)).toBe(40);
    expect(dampedSwipeOffset(SWIPE_THRESHOLD)).toBe(SWIPE_THRESHOLD);

    const past = dampedSwipeOffset(SWIPE_THRESHOLD + 40);
    expect(past).toBeGreaterThan(SWIPE_THRESHOLD);
    expect(past).toBeLessThan(SWIPE_THRESHOLD + 40);
    expect(dampedSwipeOffset(500)).toBe(SWIPE_MAX_OFFSET);
  });

  it('commits add-to-queue only for horizontal gestures released past threshold', () => {
    expect(shouldCommitSwipeQueue('undecided', SWIPE_THRESHOLD)).toBe(false);
    expect(shouldCommitSwipeQueue('scroll', SWIPE_THRESHOLD)).toBe(false);
    expect(shouldCommitSwipeQueue('horizontal', SWIPE_THRESHOLD - 1)).toBe(false);
    expect(shouldCommitSwipeQueue('horizontal', SWIPE_THRESHOLD)).toBe(true);
    expect(shouldCommitSwipeQueue('horizontal', SWIPE_MAX_OFFSET)).toBe(true);
  });
});

describe('SwipeableSongRow rendering and styles', () => {
  it('wraps swipeable song rows without setting transforms at rest and preserves direct row classes', () => {
    const markup = renderToStaticMarkup(
      createElement(
        SwipeableSongRow,
        { className: 'song-result', onSwipeQueue: () => undefined },
        createElement('span', null, 'Song row'),
      ),
    );

    expect(markup).toContain('class="song-swipe-row is-swipeable"');
    expect(markup).toContain('class="song-swipe-action" aria-hidden="true"');
    expect(markup).toContain('>Queue</span>');
    expect(markup).toContain('class="song-result song-swipe-content"');
    expect(markup).not.toContain('translateX');
  });

  it('falls back to a plain container when swipe is disabled or omitted', () => {
    const disabledMarkup = renderToStaticMarkup(
      createElement(
        SwipeableSongRow,
        { className: 'library-song reordering', disabled: true, onSwipeQueue: () => undefined },
        createElement('span', null, 'Song row'),
      ),
    );

    expect(disabledMarkup).toBe('<div class="library-song reordering"><span>Song row</span></div>');
  });

  it('uses touch-action pan-y, clips the reveal strictly to the left swiped width above the bottom border, and scopes overflow clipping', () => {
    expect(songCardCss).toMatch(/\.song-swipe-row\.is-swipeable\s*\{\s*touch-action:\s*pan-y;\s*\}/);
    expect(songCardCss).toMatch(/\.song-swipe-row\.is-swiping\s*\{[^}]*overflow:\s*hidden;/);
    expect(songCardCss).toMatch(
      /\.song-swipe-action\s*\{[^}]*top:\s*0;[^}]*bottom:\s*1px;[^}]*left:\s*0;[^}]*width:\s*var\(--swipe-offset,\s*0px\);[^}]*overflow:\s*hidden;[^}]*padding:\s*0;[^}]*border-radius:\s*var\(--radius-control,\s*6px\)\s+0\s+0\s+var\(--radius-control,\s*6px\);/,
    );
    expect(songCardCss).toMatch(/\.song-swipe-action-inner\s*\{[^}]*padding-inline:\s*16px;/);
    expect(songCardCss).toContain('.song-swipe-row.is-armed .song-swipe-action');
    expect(songCardCss).toContain('prefers-reduced-motion: reduce');
  });

  it('raises a row above later rows while its card menu is open', () => {
    expect(songCardCss).toMatch(/\.song-swipe-row:has\(\.song-versions-menu\.is-open\)[\s\S]*?z-index:\s*40;/);
  });
});
