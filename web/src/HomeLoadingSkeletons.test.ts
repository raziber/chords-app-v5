import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { CatalogPlaylistSkeletons, nextHomeLayoutReservation, readCatalogPlaceholderCount, saveCatalogPlaceholderCount, showHomeLoadingSkeletons, SuggestedSkeletons } from './HomeLoadingSkeletons';

describe('Home skeletons', () => {
  it('renders the same eight suggested row boxes without interactive fake content', () => {
    const html = renderToStaticMarkup(createElement(SuggestedSkeletons));
    expect(html.match(/class="library-song song-swipe-content"/g)).toHaveLength(8);
    expect(html).toContain('class="song-list home-loading-skeleton" aria-hidden="true"');
    expect(html).toContain('class="song-card interactive-song-card"');
    expect(html).not.toMatch(/<button|<a[ >]|tabindex|role="button"/i);
  });
  it('renders matching responsive playlist grid and card boxes for the remembered count', () => {
    const html = renderToStaticMarkup(createElement(CatalogPlaylistSkeletons, { count: 3 }));
    expect(html.match(/class="catalog-playlist-card home-loading-skeleton"/g)).toHaveLength(3);
    expect(html).toContain('class="catalog-playlist-grid home-loading-skeleton"');
    expect(html).toContain('class="playlist-cover playlist-cover-large skeleton-fill"');
    expect(html).not.toMatch(/<button|<a[ >]|tabindex|role="button"/i);
  });
  it('only shows loading placeholders when real content is absent and no error is present', () => {
    expect(showHomeLoadingSkeletons(true, 0)).toBe(true);
    expect(showHomeLoadingSkeletons(true, 5)).toBe(false);
    expect(showHomeLoadingSkeletons(false, 0)).toBe(false);
    expect(showHomeLoadingSkeletons(true, 0, true)).toBe(false);
    expect(showHomeLoadingSkeletons(false, 0, true)).toBe(false);
  });
  it('keeps cold loading slots synchronously when partial content arrives, then resets on a new visit', () => {
    const initial = { visit: 1, count: 0 };
    const cold = nextHomeLayoutReservation(initial, 1, true, 8, 0);
    expect(cold).toEqual({ visit: 1, count: 8 });
    // First result and last result arrive separately: neither collapses the grid.
    expect(nextHomeLayoutReservation(cold, 1, false, 8, 3)).toBe(cold);
    expect(nextHomeLayoutReservation(cold, 1, false, 8, 8)).toBe(cold);
    expect(nextHomeLayoutReservation(cold, 2, false, 8, 3)).toEqual({ visit: 2, count: 0 });
    expect(nextHomeLayoutReservation(cold, 1, false, 8, 0)).toEqual({ visit: 1, count: 0 });
    expect(nextHomeLayoutReservation(cold, 1, true, 8, 0, true)).toEqual({ visit: 1, count: 0 });
  });
  it('preserves a playlist reservation independently of simultaneous or delayed suggested results', () => {
    const list = nextHomeLayoutReservation({ visit: 5, count: 0 }, 5, true, 4, 0);
    const suggestions = nextHomeLayoutReservation({ visit: 5, count: 0 }, 5, true, 8, 0);
    expect(nextHomeLayoutReservation(list, 5, false, 4, 2).count).toBe(4);
    expect(nextHomeLayoutReservation(suggestions, 5, false, 8, 5).count).toBe(8);
    expect(nextHomeLayoutReservation(list, 5, false, 4, 0).count).toBe(0);
  });
  it('remembers an exact last successful playlist count including a genuinely empty catalog', () => {
    let value: string | null = null;
    const storage = { getItem: () => value, setItem: (_key: string, next: string) => { value = next; } };
    expect(readCatalogPlaceholderCount(storage)).toBe(4);
    saveCatalogPlaceholderCount(3, storage);
    expect(readCatalogPlaceholderCount(storage)).toBe(3);
    saveCatalogPlaceholderCount(0, storage);
    expect(readCatalogPlaceholderCount(storage)).toBe(0);
    value = 'invalid';
    expect(readCatalogPlaceholderCount(storage)).toBe(4);
    expect(readCatalogPlaceholderCount({ getItem: () => { throw new Error('blocked'); } })).toBe(4);
  });
});
