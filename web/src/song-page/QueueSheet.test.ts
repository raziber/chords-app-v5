import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  computeDragAutoScrollDelta,
  partitionQueueForDisplay,
  QueueSheet,
  resolvePointerDropTarget,
  resolveQueueDropIndex,
  resolveQueueHistoryDropIndex,
  resolveQueueKeyboardReorder,
  shouldDismissQueueSheet,
} from './QueueSheet';
import { addSongToQueue, type SongQueue } from '../songQueue';
import type { Song } from '../types';

const queueCss: string = readFileSync(new URL('../queue.css', import.meta.url), 'utf8');
const songPageCss: string = readFileSync(new URL('./song-page.css', import.meta.url), 'utf8');

const song = (id: string, title = `Song ${id}`, artist = `Artist ${id}`): Song => ({
  id,
  title,
  artist,
});

describe('QueueSheet data helpers', () => {
  it('dismisses the sheet on a long drag or a downward flick', () => {
    expect(shouldDismissQueueSheet(80, 0)).toBe(true);
    expect(shouldDismissQueueSheet(40, 0.8)).toBe(true);
    expect(shouldDismissQueueSheet(40, 0.2)).toBe(false);
    expect(shouldDismissQueueSheet(10, 2)).toBe(false);
  });

  it('partitions active queue into Now Playing, Up Next, and newest-first Recently Played', () => {
    const queue: SongQueue = {
      songs: [song('a', 'Current Track'), song('b', 'Next One'), song('c', 'After That')],
      currentIndex: 0,
      source: 'Campfire Set',
      history: [song('h1', 'Older Track'), song('h2', 'Just Played')],
      fallbackSongs: [],
    };

    const parts = partitionQueueForDisplay(queue);
    expect(parts.nowPlaying).toEqual({ song: queue.songs[0], index: 0 });
    expect(parts.upNext).toEqual([
      { song: queue.songs[1], index: 1 },
      { song: queue.songs[2], index: 2 },
    ]);
    expect(parts.recentlyPlayed).toEqual([
      { song: queue.history[1], index: 1 },
      { song: queue.history[0], index: 0 },
    ]);
    expect(parts.minReorderIndex).toBe(1);
  });

  it('places all queued songs in Up Next when no song is currently active', () => {
    const queue: SongQueue = {
      songs: [song('a'), song('b')],
      currentIndex: -1,
      source: 'Your queue',
      history: [],
      fallbackSongs: [],
    };

    const parts = partitionQueueForDisplay(queue);
    expect(parts.nowPlaying).toBeNull();
    expect(parts.upNext.map((entry) => entry.index)).toEqual([0, 1]);
    expect(parts.minReorderIndex).toBe(0);
  });

  it('resolves drag-and-drop reorder indices accurately within the Up Next slice', () => {
    // Queue: [0: Current, 1: A, 2: B, 3: C] -> minIndex = 1, maxIndex = 3
    expect(resolveQueueDropIndex(1, 3, true, 1, 3)).toBe(3);
    expect(resolveQueueDropIndex(1, 3, false, 1, 3)).toBe(2);
    expect(resolveQueueDropIndex(3, 1, false, 1, 3)).toBe(1);
    expect(resolveQueueDropIndex(3, 1, true, 1, 3)).toBe(2);
    expect(resolveQueueDropIndex(2, 2, false, 1, 3)).toBe(2);
    expect(resolveQueueDropIndex(2, 0, false, 1, 3)).toBe(1);
  });

  it('resolves keyboard reorder and history drag-drop insertion indices', () => {
    expect(resolveQueueKeyboardReorder('ArrowUp', 2, 1, 3)).toBe(1);
    expect(resolveQueueKeyboardReorder('ArrowUp', 1, 1, 3)).toBeNull();
    expect(resolveQueueKeyboardReorder('ArrowDown', 2, 1, 3)).toBe(3);
    expect(resolveQueueKeyboardReorder('ArrowDown', 3, 1, 3)).toBeNull();
    expect(resolveQueueKeyboardReorder('Enter', 2, 1, 3)).toBeNull();

    // Queue: [0: Current, 1: A, 2: B] -> minIndex = 1, maxInsertIndex = 3
    expect(resolveQueueHistoryDropIndex(1, false, 1, 3)).toBe(1);
    expect(resolveQueueHistoryDropIndex(1, true, 1, 3)).toBe(2);
    expect(resolveQueueHistoryDropIndex(2, true, 1, 3)).toBe(3);
    expect(resolveQueueHistoryDropIndex(0, false, 1, 3)).toBe(1);
  });

  it('resolves touch pointer drop targets across rows, gaps, and empty drop zones', () => {
    const rows = [
      { index: 1, top: 100, height: 50 },
      { index: 2, top: 152, height: 50 },
      { index: 3, top: 204, height: 50 },
    ];

    expect(resolvePointerDropTarget(80, rows, 'up-next')).toEqual({ kind: 'row', index: 1, after: false });
    expect(resolvePointerDropTarget(110, rows, 'up-next')).toEqual({ kind: 'row', index: 1, after: false });
    expect(resolvePointerDropTarget(140, rows, 'up-next')).toEqual({ kind: 'row', index: 1, after: true });
    expect(resolvePointerDropTarget(151, rows, 'up-next')).toEqual({ kind: 'row', index: 1, after: true });
    expect(resolvePointerDropTarget(165, rows, 'up-next')).toEqual({ kind: 'row', index: 2, after: false });
    expect(resolvePointerDropTarget(190, rows, 'up-next')).toEqual({ kind: 'row', index: 2, after: true });
    expect(resolvePointerDropTarget(260, rows, 'up-next')).toEqual({ kind: 'row', index: 3, after: true });

    expect(resolvePointerDropTarget(120, [], 'history', { top: 100, bottom: 160 })).toEqual({ kind: 'list-end' });
    expect(resolvePointerDropTarget(300, [], 'history', { top: 100, bottom: 160 })).toBeNull();
    expect(resolvePointerDropTarget(120, [], 'up-next', { top: 100, bottom: 160 })).toBeNull();
  });

  it('computes vertical autoscroll deltas near the top and bottom edges of the queue body', () => {
    expect(computeDragAutoScrollDelta(110, 100, 500)).toBeLessThan(0);
    expect(computeDragAutoScrollDelta(250, 100, 500)).toBe(0);
    expect(computeDragAutoScrollDelta(490, 100, 500)).toBeGreaterThan(0);
    expect(computeDragAutoScrollDelta(100, 100, 100)).toBe(0);
  });
});

describe('QueueSheet redesigned UI and CSS', () => {
  it('renders highlighted Now Playing, reorderable Up Next, and vertical compact Recently Played', () => {
    const queue: SongQueue = {
      songs: [
        song('now', 'Blackbird', 'The Beatles'),
        song('u1', 'Hallelujah', 'Jeff Buckley'),
        song('u2', 'Wish You Were Here', 'Pink Floyd'),
      ],
      currentIndex: 0,
      source: 'Acoustic Evening',
      history: [song('h1', 'Fast Car', 'Tracy Chapman'), song('h2', 'Jolene', 'Dolly Parton')],
      fallbackSongs: [],
    };

    const markup = renderToStaticMarkup(createElement(QueueSheet, {
      queue,
      move: () => undefined,
      restore: () => undefined,
      remove: () => undefined,
      reorder: () => undefined,
      clear: () => undefined,
      close: () => undefined,
    }));

    expect(markup).toContain('role="dialog"');
    expect(markup).toContain('aria-labelledby="queue-title"');
    expect(markup).toContain('<h2 id="queue-title">Queue</h2>');
    expect(markup).toContain('class="queue-source-label">Acoustic Evening</span>');

    // Now Playing section
    expect(markup).toContain('class="queue-now-playing"');
    expect(markup).toContain('<h3 id="queue-now-playing-title">Now playing</h3>');
    expect(markup).toContain('<strong>Blackbird</strong>');
    expect(markup).toContain('aria-label="Remove Blackbird"');

    // Up Next section uses drag-and-drop plus keyboard drag handle without visible up/down arrow buttons
    expect(markup).toContain('<h3 id="queue-up-next-title">Up next</h3>');
    expect(markup).toContain('class="queue-clear-btn">Clear</button>');
    expect(markup).toContain('class="queue-up-next-list"');
    expect(markup).toContain('draggable="true"');
    expect(markup).toContain('class="queue-drag-handle"');
    expect(markup).toContain('aria-label="Reorder Hallelujah, use Up or Down arrow keys"');
    expect(markup).toContain('aria-label="Reorder Wish You Were Here, use Up or Down arrow keys"');
    expect(markup).not.toContain('Move Hallelujah up');
    expect(markup).not.toContain('Move Hallelujah down');
    expect(markup).not.toContain('Move Wish You Were Here up');
    expect(markup).not.toContain('Move Wish You Were Here down');
    expect(markup).toContain('aria-label="Remove Hallelujah"');

    // Recently played vertical list, newest first, draggable with one-tap Add to queue button
    expect(markup).toContain('<h3 id="queue-history-title">Recently played</h3>');
    expect(markup).toContain('class="queue-history-list"');
    expect(markup).toContain('class="queue-history-row" draggable="true"');
    expect(markup).toContain('aria-label="Add Jolene to queue"');
    expect(markup).toContain('aria-label="Add Fast Car to queue"');
    expect(markup.indexOf('Jolene')).toBeLessThan(markup.indexOf('Fast Car'));

    // Section order: Now Playing -> Up Next -> Recently Played
    expect(markup.indexOf('queue-now-playing-title')).toBeLessThan(markup.indexOf('queue-up-next-title'));
    expect(markup.indexOf('queue-up-next-title')).toBeLessThan(markup.indexOf('queue-history-title'));
  });

  it('renders clean empty states when queue has no upcoming songs', () => {
    const emptyMarkup = renderToStaticMarkup(createElement(QueueSheet, {
      queue: { songs: [], currentIndex: -1, source: '', history: [], fallbackSongs: [] },
      move: () => undefined,
      restore: () => undefined,
      remove: () => undefined,
      reorder: () => undefined,
      clear: () => undefined,
      close: () => undefined,
    }));

    expect(emptyMarkup).not.toContain('queue-now-playing');
    expect(emptyMarkup).not.toContain('queue-clear-btn');
    expect(emptyMarkup).toContain('class="queue-empty"');
    expect(emptyMarkup).toContain('Your queue is empty');
  });

  it('renders duplicate queued songs cleanly as separate rows', () => {
    const repeated = addSongToQueue(
      addSongToQueue({ songs: [song('now', 'Current')], currentIndex: 0, source: 'Your queue', history: [], fallbackSongs: [] }, song('dup', 'Blackbird', 'The Beatles')),
      song('dup', 'Blackbird', 'The Beatles'),
    );
    const markup = renderToStaticMarkup(createElement(QueueSheet, {
      queue: repeated,
      move: () => undefined,
      restore: () => undefined,
      remove: () => undefined,
      reorder: () => undefined,
      clear: () => undefined,
      close: () => undefined,
    }));
    expect(markup.match(/<strong>Blackbird<\/strong>/g)).toHaveLength(2);
    expect(markup).toContain('<span class="queue-count">2</span>');
  });

  it('prevents horizontal scrolling, reserves scrollbar gutter, and supports touch drag styling', () => {
    expect(queueCss).toMatch(/\.queue-sheet\s*\{[^}]*overflow-x:\s*hidden;/);
    expect(queueCss).toMatch(/\.queue-body\s*\{[^}]*overflow-y:\s*auto;[^}]*overflow-x:\s*hidden;[^}]*scrollbar-gutter:\s*stable;/);
    expect(queueCss).toMatch(/\.queue-history-list\s*\{[^}]*flex-direction:\s*column;[^}]*overflow-x:\s*hidden;/);
    expect(queueCss).toMatch(/\.queue-drag-handle\s*\{[^}]*touch-action:\s*none;/);
    // After a snap-back the sheet-in animation must not replay.
    expect(queueCss).toMatch(/\.queue-sheet\.is-sheet-settled\s*\{\s*animation:\s*none;\s*\}/);
    expect(queueCss).toContain('.queue-drag-ghost');
    // No X close button on mobile (swipe/backdrop close); desktop keeps it.
    expect(queueCss).toMatch(/\.queue-close-btn\s*\{[^}]*display:\s*none;/);
    expect(queueCss).toMatch(
      /@media \(min-width: 768px\)\s*\{[\s\S]*\.queue-close-btn\s*\{\s*display:\s*grid;\s*\}/,
    );
    expect(queueCss).toContain('.queue-sheet.is-touch-dragging');
    expect(queueCss).not.toContain('overflow-x: auto');
    expect(songPageCss).not.toContain('.queue-history');
    expect(songPageCss).not.toContain('.queue-sheet');
    expect(queueCss).toMatch(/\.modal-backdrop\.queue-backdrop\s*\{[^}]*align-items:\s*flex-end;/);
    expect(queueCss).toMatch(
      /@media \(min-width: 768px\)\s*\{[\s\S]*\.modal-backdrop\.queue-backdrop\s*\{[^}]*justify-content:\s*flex-end;/,
    );
    expect(queueCss).toMatch(
      /@media \(min-width: 768px\)\s*\{[\s\S]*\.queue-sheet-handle\s*\{\s*display:\s*none;\s*\}/,
    );
  });
});
