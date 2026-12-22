// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { sheetDragOffset, shouldDismissDialogSheet, shouldSuppressDragClick } from './DialogBackdrop';
import { claimSheetDragTouch } from './sheetDrag';
import { transposeStepsLabel } from './song-page/SongHeader';

const emberCss: string = readFileSync(new URL('./ember.css', import.meta.url), 'utf8');
const backdropSource: string = readFileSync(new URL('./DialogBackdrop.tsx', import.meta.url), 'utf8');
const strummingSource: string = readFileSync(new URL('./create-song/StrummingEditor.tsx', import.meta.url), 'utf8');
const pickerSource: string = readFileSync(new URL('./PlaylistPicker.tsx', import.meta.url), 'utf8');
const queueCss: string = readFileSync(new URL('./queue.css', import.meta.url), 'utf8');
const queueSource: string = readFileSync(new URL('./song-page/QueueSheet.tsx', import.meta.url), 'utf8');
const searchLibraryCss: string = readFileSync(new URL('./search-library.css', import.meta.url), 'utf8');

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

  it('closes immediately on swipe-dismiss so the next tap is not swallowed', () => {
    // Regression: the backdrop stayed mounted for the 240ms slide-out and
    // intercepted the first tap on a chord beneath it. Dismissal now closes
    // at once and animates a pointer-transparent detached clone.
    expect(backdropSource).toContain("clone.style.pointerEvents = 'none'");
    expect(backdropSource).toContain('document.body.appendChild(clone)');
    expect(backdropSource).not.toContain('setTimeout(() => onClose.current(), 240)');
    expect(emberCss).toMatch(/\.is-sheet-dismissing \{[^}]*pointer-events: none;/);
  });

  it('dismiss clone subtree is fully non-interactive', () => {
    // Regression: pointer-events:none on the clone root alone left the first
    // tap after swipe-close dead while the clone animated out.
    expect(backdropSource).toContain("clone.classList.add('is-sheet-dismiss-clone')");
    expect(backdropSource).toContain('clone.inert = true');
    expect(emberCss).toMatch(/\.is-sheet-dismiss-clone,\s*\.is-sheet-dismiss-clone \* \{[^}]*pointer-events: none !important;/);
    // Drag-click suppression must not eat a real tap on a connected element.
    expect(backdropSource).toContain("target.closest('.is-sheet-dismiss-clone')");
  });

  it('queue and actions closing backdrops are tap-transparent', () => {
    expect(queueCss).toMatch(/\.modal-backdrop\.queue-backdrop\.is-closing \{[^}]*pointer-events: none;/);
    expect(queueCss).toMatch(/\.modal-backdrop\.queue-backdrop\.is-closing \* \{[^}]*pointer-events: none !important;/);
    expect(queueSource).toContain('backdropRef.current?.classList.add("is-closing")');
    expect(searchLibraryCss).toMatch(/\.is-closing \.song-actions-backdrop\{[^}]*pointer-events:none\}/);
    expect(searchLibraryCss).toMatch(/\.is-closing \.song-actions-panel \*\{pointer-events:none!important\}/);
  });

  it('suppresses only the drag own click, never a later tap', () => {
    expect(shouldSuppressDragClick(1050, 1000, 1)).toBe(true);
    expect(shouldSuppressDragClick(1500, 1000, 1)).toBe(false);
    expect(shouldSuppressDragClick(1050, 1000, 0)).toBe(false);
  });

  it('claims drag touch gestures so Chrome does not swallow the next tap click', () => {
    // Regression (reproduced in headless Chromium, mobile touch): after a
    // swipe-close, a tap within ~250ms reached the chord button as
    // pointer/touch events but Chrome synthesized no mousedown/click — it
    // treated the unclaimed swipe as a scroll/fling and ate the tap.
    // preventDefault on touchmove/touchend during a real drag fixes it.
    const listeners = new Map<string, { handler: (e: TouchEvent) => void; options?: AddEventListenerOptions }>();
    const element = {
      addEventListener: (type: string, handler: (e: TouchEvent) => void, options?: AddEventListenerOptions) => listeners.set(type, { handler, options }),
      removeEventListener: (type: string) => listeners.delete(type),
    } as unknown as HTMLElement;
    let moved = false;
    const unclaim = claimSheetDragTouch(element, () => moved);
    expect(listeners.get('touchmove')?.options).toEqual({ passive: false });
    expect(listeners.get('touchend')?.options).toEqual({ passive: false });
    const tapEnd = { preventDefault: () => { throw new Error('plain tap must not be claimed'); } } as unknown as TouchEvent;
    listeners.get('touchend')!.handler(tapEnd);
    moved = true;
    let prevented = 0;
    const dragEnd = { preventDefault: () => { prevented += 1; } } as unknown as TouchEvent;
    listeners.get('touchmove')!.handler(dragEnd);
    listeners.get('touchend')!.handler(dragEnd);
    expect(prevented).toBe(2);
    unclaim();
    expect(listeners.size).toBe(0);
    expect(backdropSource).toContain('claimSheetDragTouch(container');
    expect(queueSource).toContain('claimSheetDragTouch(backdropRef.current');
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
