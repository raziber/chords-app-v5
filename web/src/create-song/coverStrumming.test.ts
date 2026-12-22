import { describe, expect, it } from 'vitest';
import { coverCropRect, isCoverDataUrl } from './coverImage';
import { handleStrumGridKey, newStrummingPattern, nextStrumCode, nextStrumCursor, paintStrumSlot, resizeMeasures, slotsPerBar, strumKeyAction, StrummingPatternDialog, strummingSummary, swallowStrumGridKeyUp } from './StrummingEditor';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { buildCreateSongInput, draftFromSong, EMPTY_SONG_DRAFT } from './songEditorModel';
import { validAlbumCoverUrl } from '../SongCover';

const cover = `data:image/jpeg;base64,${'A'.repeat(400)}`;
const pattern = { part: 'Chorus', denominator: 8, bpm: 96, is_triplet: false, measures: [3, 202, 1, 103, 1, 101, 2, 202] };

describe('uploaded cover + strumming patterns in the editor model', () => {
  it('round-trips cover and patterns through draft <-> song payload', () => {
    const draft = { ...EMPTY_SONG_DRAFT, title: 'Mine', body: '[Verse]\nAm\nHi', coverImage: cover, strummings: [pattern] };
    const input = buildCreateSongInput(draft);
    expect(input.album_cover_url).toBe(cover);
    expect(input.strummings).toEqual([pattern]);
    const restored = draftFromSong({ id: 'user-1', title: 'Mine', artist: 'Me', album_cover_url: cover, strummings: [pattern], sections: [] });
    expect(restored.coverImage).toBe(cover);
    expect(restored.strummings).toEqual([pattern]);
  });

  it('does not capture catalog https covers as uploads', () => {
    const restored = draftFromSong({ id: 'x', title: 'T', artist: 'A', album_cover_url: 'https://example.com/c.jpg', sections: [] });
    expect(restored.coverImage).toBeUndefined();
  });

  it('validates cover data URLs and crop geometry', () => {
    expect(isCoverDataUrl(cover)).toBe(true);
    expect(isCoverDataUrl('data:image/gif;base64,AAAA')).toBe(false);
    expect(validAlbumCoverUrl(cover)).toBe(cover);
    expect(coverCropRect(1000, 600)).toEqual({ x: 200, y: 0, size: 600 });
  });

  it('new patterns start unnamed and inherit song BPM; brush paints slots', () => {
    const fresh = newStrummingPattern();
    expect(fresh.part).toBe('');
    expect(fresh.bpm).toBeUndefined();
    expect(paintStrumSlot(fresh.measures, 2, 1)).toEqual([202, 202, 1, 202, 202, 202, 202, 202]);
    expect(paintStrumSlot(fresh.measures, 0, 202)).toBe(fresh.measures);
    expect(strummingSummary(pattern)).toBe('>↓ – ↓ >↑ ↓ ↑ x↓ –');
    const inherited = { ...pattern, bpm: undefined };
    const input = buildCreateSongInput({ ...EMPTY_SONG_DRAFT, title: 'Mine', body: '[Verse]\nAm\nHi', bpm: '90', strummings: [inherited] });
    expect(input.bpm).toBe(90);
    expect(input.strummings?.[0].bpm).toBeUndefined();
  });

  it('cycles strum codes and resizes measures preserving strokes', () => {
    expect([202, 1, 101, 3, 103, 2].map(nextStrumCode)).toEqual([1, 101, 3, 103, 2, 202]);
    expect(slotsPerBar(8, true)).toBe(12);
    expect(resizeMeasures(pattern, 2)).toHaveLength(16);
    expect(resizeMeasures(pattern, 2).slice(0, 8)).toEqual(pattern.measures);
  });
});

describe('strumming dialog keyboard + playback', () => {
  it('maps keys to write/move actions and advances after writing', () => {
    expect(strumKeyAction('ArrowDown')).toEqual({ type: 'write', code: 1 });
    expect(strumKeyAction('ArrowDown', true)).toEqual({ type: 'write', code: 3 });
    expect(strumKeyAction('ArrowUp')).toEqual({ type: 'write', code: 101 });
    expect(strumKeyAction('ArrowUp', true)).toEqual({ type: 'write', code: 103 });
    expect(strumKeyAction(' ')).toEqual({ type: 'write', code: 202 });
    expect(strumKeyAction('x')).toEqual({ type: 'write', code: 2 });
    expect(strumKeyAction('d')).toEqual({ type: 'write', code: 1 });
    expect(strumKeyAction('u')).toEqual({ type: 'write', code: 101 });
    expect(strumKeyAction('ArrowLeft')).toEqual({ type: 'move', delta: -1 });
    expect(strumKeyAction('ArrowRight')).toEqual({ type: 'move', delta: 1 });
    expect(strumKeyAction('q')).toBeNull();
    expect(nextStrumCursor(0, { type: 'write', code: 1 }, 8)).toBe(1);
    expect(nextStrumCursor(7, { type: 'write', code: 1 }, 8)).toBe(7);
    expect(nextStrumCursor(0, { type: 'move', delta: -1 }, 8)).toBe(0);
  });

  it('renders play button at effective BPM and keyboard hint', () => {
    const markup = renderToStaticMarkup(createElement(StrummingPatternDialog, {
      pattern: { part: '', denominator: 8, is_triplet: false, measures: Array(8).fill(202) },
      songBpm: 90,
      onChange: () => undefined,
      onRemove: () => undefined,
      onClose: () => undefined,
    }));
    expect(markup).toContain('Play pattern at 90 bpm');
    // Compact key-chip legend instead of a hint paragraph; the full
    // description lives in the grid aria-label for screen readers.
    expect(markup).toContain('strumming-key-legend');
    expect(markup).toContain('<kbd>↓</kbd>');
    expect(markup).toContain('<kbd>⇧</kbd>');
    expect(markup).toContain('Space</kbd>');
    expect(markup).toContain('<kbd>X</kbd>');
    expect(markup).toContain('<kbd>←</kbd>');
    expect(markup).not.toContain('Pick a stroke, then tap or drag to paint. Keyboard');
    expect(markup).toContain('Space a rest');
    expect(markup).toContain('Keys only affect the pattern');
    expect(markup).toContain('is-cursor');
    // One focusable grid container; slots are not buttons, so Space/Enter
    // cannot activate anything.
    expect(markup).toContain('role="grid"');
    expect(markup).toContain('tabindex="0"');
    expect(markup).not.toMatch(/<button[^>]*data-strum-slot/);
    expect(markup).toContain('role="gridcell"');
  });

  it('captures handled grid keys so they never scroll, activate, or jump focus', () => {
    const measures = Array(8).fill(202);
    const fakeKey = (key: string, extra: object = {}) => {
      const calls: string[] = [];
      return {
        event: {
          key,
          preventDefault: () => calls.push('preventDefault'),
          stopPropagation: () => calls.push('stopPropagation'),
          ...extra,
        },
        calls,
      };
    };
    for (const [key, code] of [['ArrowDown', 1], ['ArrowUp', 101], [' ', 202], ['x', 2], ['d', 1]] as const) {
      const { event, calls } = fakeKey(key);
      const result = handleStrumGridKey(event, 2, measures);
      expect(result?.measures[2]).toBe(code);
      expect(result?.cursor).toBe(3);
      expect(calls).toEqual(['preventDefault', 'stopPropagation']);
    }
    // Arrows only move the slot cursor.
    const left = fakeKey('ArrowLeft');
    expect(handleStrumGridKey(left.event, 2, measures)).toEqual({ measures, cursor: 1 });
    expect(left.calls).toEqual(['preventDefault', 'stopPropagation']);
    // Enter cycles in place + advances, captured (no button activation).
    const enter = fakeKey('Enter');
    const cycled = handleStrumGridKey(enter.event, 0, measures);
    expect(cycled?.measures[0]).toBe(1);
    expect(cycled?.cursor).toBe(1);
    expect(enter.calls).toEqual(['preventDefault', 'stopPropagation']);
    // Unhandled / modified keys pass through untouched (Tab, Escape, Cmd+C).
    for (const [key, extra] of [['Tab', {}], ['Escape', {}], ['c', { metaKey: true }], ['q', {}]] as const) {
      const { event, calls } = fakeKey(key, extra);
      expect(handleStrumGridKey(event, 0, measures)).toBeNull();
      expect(calls).toEqual([]);
    }
    // Space/Enter keyup is swallowed too, so release cannot click anything.
    for (const key of [' ', 'Enter', 'ArrowDown']) {
      const { event, calls } = fakeKey(key);
      expect(swallowStrumGridKeyUp(event)).toBe(true);
      expect(calls).toEqual(['preventDefault', 'stopPropagation']);
    }
    const tabUp = fakeKey('Tab');
    expect(swallowStrumGridKeyUp(tabUp.event)).toBe(false);
    expect(tabUp.calls).toEqual([]);
  });
});
