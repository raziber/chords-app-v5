// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sheetDragOffset, shouldDismissDialogSheet } from './DialogBackdrop';
import { transposeStepsLabel } from './song-page/SongHeader';

const emberCss: string = readFileSync(new URL('./ember.css', import.meta.url), 'utf8');
const backdropSource: string = readFileSync(new URL('./DialogBackdrop.tsx', import.meta.url), 'utf8');
const strummingSource: string = readFileSync(new URL('./create-song/StrummingEditor.tsx', import.meta.url), 'utf8');
const pickerSource: string = readFileSync(new URL('./PlaylistPicker.tsx', import.meta.url), 'utf8');

describe('mobile dialog sheets', () => {
  it('dismisses on distance or downward flick, not on short slow drags', () => {
    expect(shouldDismissDialogSheet(80, 0)).toBe(true);
    expect(shouldDismissDialogSheet(40, 0.8)).toBe(true);
    expect(shouldDismissDialogSheet(40, 0.1)).toBe(false);
    expect(shouldDismissDialogSheet(10, 2)).toBe(false);
  });

  it('locks page scroll and captures drags only on mobile', () => {
    expect(backdropSource).toContain('lockPageScroll(document.body, window)');
    expect(backdropSource).toContain("matchMedia('(max-width: 767px)')");
    expect(backdropSource).toContain('is-sheet-settled');
    expect(backdropSource).toContain('setPointerCapture');
  });

  it('hides close X and blocks touch-through on mobile sheets', () => {
    expect(emberCss).toMatch(/@media \(max-width: 767px\) \{[\s\S]*\.modal-backdrop \.close,[\s\S]*display: none;/);
    expect(emberCss).toMatch(/\.modal-backdrop,\s*\.dialog-backdrop \{[^}]*touch-action: none;[^}]*overscroll-behavior: contain;/);
    expect(emberCss).toMatch(/\.is-sheet-settled \{\s*animation: none !important;\s*\}/);
  });

  it('sheet itself carries touch-action none so the browser cannot steal the gesture', () => {
    // Regression: touch-action on the backdrop alone never applied because the
    // sheet is the scroll container; pointercancel killed every swipe-down.
    expect(emberCss).toMatch(/\.modal-backdrop > \*,\s*\.dialog-backdrop > \* \{[^}]*touch-action: none;/);
    expect(backdropSource).toContain('suppressClickRef');
    expect(backdropSource).toContain('onClickCapture');
  });

  it('splits gestures between content scroll and sheet drag', () => {
    expect(sheetDragOffset(120, 0)).toEqual({ distance: 120, scrollTop: 0 });
    expect(sheetDragOffset(-60, 0)).toEqual({ distance: 0, scrollTop: 60 });
    expect(sheetDragOffset(40, 100)).toEqual({ distance: 0, scrollTop: 60 });
    expect(sheetDragOffset(160, 100)).toEqual({ distance: 60, scrollTop: 0 });
  });

  it('allows drags from buttons but not text entry or paint grids', () => {
    expect(backdropSource).toContain("closest('input, textarea, select, [contenteditable], [role=\"grid\"], [data-no-sheet-drag]')");
    expect(backdropSource).not.toContain("closest('button");
  });

  it('routes strumming dialog and mobile playlist picker through the shared sheet', () => {
    expect(strummingSource).toContain('<DialogBackdrop className="strumming-dialog-backdrop"');
    expect(pickerSource).toContain('<DialogBackdrop close=');
  });
});

describe('chords strip and transpose amount', () => {
  it('wraps the chords strip instead of scrolling', () => {
    expect(emberCss).toMatch(/\.song-chord-strip-list \{\s*flex-wrap: wrap;[^}]*overflow: visible;/);
  });

  it('labels transpose steps signed, empty at zero', () => {
    expect(transposeStepsLabel(2)).toBe('+2');
    expect(transposeStepsLabel(-1)).toBe('-1');
    expect(transposeStepsLabel(0)).toBe('');
  });
});
