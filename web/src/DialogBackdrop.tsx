/** Modal backdrop with shared keyboard, focus, scroll-lock, and mobile swipe-down dismissal. */
import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { claimSheetDragTouch, lockPageScroll, shouldDismissSheetDrag } from './sheetDrag';

/** Downward flick velocity (px/ms) that dismisses even on a short drag. */
export const SHEET_FLICK_VELOCITY = 0.55;

/** Whether a sheet drag release should dismiss: far enough, or flicked down. */
export function shouldDismissDialogSheet(distance: number, velocity: number): boolean {
  return shouldDismissSheetDrag(distance) || (velocity > SHEET_FLICK_VELOCITY && distance > 24);
}

/**
 * Text entry, sliders, and paint grids keep their own touch behavior. Buttons and
 * links may start a drag; a real drag suppresses their click, a tap still clicks.
 */
export function isSheetDragTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return !target.closest('input, textarea, select, [contenteditable], [role="grid"], [data-no-sheet-drag]');
}

/**
 * Splits a vertical gesture between scrolling sheet content and dragging the
 * sheet: swipe up scrolls content, swipe down scrolls back to the top first,
 * and only the remainder moves the sheet.
 */
export function sheetDragOffset(rawDelta: number, startScrollTop: number): { distance: number; scrollTop: number } {
  return {
    distance: Math.max(0, rawDelta - startScrollTop),
    scrollTop: Math.max(0, startScrollTop - rawDelta),
  };
}

/** Window after a drag release in which its own synthetic click may arrive. */
export const DRAG_CLICK_SUPPRESS_MS = 100;

/** Only the drag's own click (immediately after release) is suppressed, never a later tap. */
export function shouldSuppressDragClick(clickTime: number, dragEndTime: number, detail: number): boolean {
  return detail > 0 && clickTime >= dragEndTime && clickTime - dragEndTime <= DRAG_CLICK_SUPPRESS_MS;
}

type Drag = {
  pointerId: number;
  startY: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  distance: number;
  startScrollTop: number;
  moved: number;
  rafId: number;
};

export function DialogBackdrop({ close, children, className = 'modal-backdrop' }: { close: () => void; children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const closingRef = useRef(false);
  const suppressClickRef = useRef(false);
  const dragMovedRef = useRef(false);
  const onClose = useRef(close);
  onClose.current = close;
  useEffect(() => {
    // Nested dialogs (e.g. playlist picker inside the actions sheet) share the outer lock.
    const unlock = document.body.style.position === 'fixed' ? () => {} : lockPageScroll(document.body, window);
    const previous = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    const container = root.current;
    const focusable = () => Array.from(container?.querySelectorAll<HTMLElement>('button:not([disabled]), input:not([disabled]), textarea:not([disabled]), select:not([disabled]), a[href], [tabindex]:not([tabindex="-1"])') ?? []).filter(element => element.getClientRects().length > 0);
    (container?.querySelector<HTMLElement>('[autofocus]') ?? focusable()[0])?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); onClose.current(); }
      if (event.key !== 'Tab') return;
      const targets = focusable();
      if (!targets.length) { event.preventDefault(); return; }
      const first = targets[0], last = targets[targets.length - 1];
      if (event.shiftKey && (document.activeElement === first || !container?.contains(document.activeElement))) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && (document.activeElement === last || !container?.contains(document.activeElement))) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKeyDown);
    const unclaimTouch = claimSheetDragTouch(container, () => dragMovedRef.current);
    return () => { document.removeEventListener('keydown', onKeyDown); unclaimTouch(); unlock(); if (previous?.isConnected) previous.focus({ preventScroll: true }); };
  }, []);

  const sheet = () => root.current?.firstElementChild as HTMLElement | null;

  const applyDragTransform = () => {
    const drag = dragRef.current;
    const node = sheet();
    if (!drag || !node) return;
    drag.rafId = 0;
    node.style.transform = `translateY(${drag.distance}px)`;
    if (root.current) {
      const height = node.offsetHeight || 1;
      const alpha = Math.max(0.17, 0.66 * (1 - drag.distance / height));
      root.current.style.backgroundColor = `rgba(0, 0, 0, ${alpha})`;
    }
  };

  const startDrag = (event: ReactPointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || closingRef.current) return;
    if (!window.matchMedia('(max-width: 767px)').matches) return;
    const node = sheet();
    if (!node || !node.contains(event.target as Node) || !isSheetDragTarget(event.target)) return;
    dragMovedRef.current = false;
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
      distance: 0,
      startScrollTop: node.scrollTop,
      moved: 0,
      rafId: 0,
    };
    node.classList.add('is-sheet-dragging');
    root.current?.setPointerCapture(event.pointerId);
  };

  const moveDrag = (event: ReactPointerEvent) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dt = Math.max(1, event.timeStamp - drag.lastTime);
    drag.velocity = (event.clientY - drag.lastY) / dt;
    drag.lastY = event.clientY;
    drag.lastTime = event.timeStamp;
    const rawDelta = event.clientY - drag.startY;
    drag.moved = Math.max(drag.moved, Math.abs(rawDelta));
    if (drag.moved > 10) dragMovedRef.current = true;
    const offset = sheetDragOffset(rawDelta, drag.startScrollTop);
    drag.distance = offset.distance;
    const node = sheet();
    if (node && node.scrollTop !== offset.scrollTop) node.scrollTop = offset.scrollTop;
    if (!drag.rafId) drag.rafId = window.requestAnimationFrame(applyDragTransform);
  };

  const endDrag = (event: ReactPointerEvent, cancelled = false) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    if (drag.rafId) window.cancelAnimationFrame(drag.rafId);
    const distance = sheetDragOffset(event.clientY - drag.startY, drag.startScrollTop).distance;
    // A drag that started on a button must not also trigger its click. The
    // suppression is short-lived so it can never eat the user's next tap.
    if (drag.moved > 10) {
      suppressClickRef.current = true;
      window.setTimeout(() => { suppressClickRef.current = false; }, 350);
    }
    const node = sheet();
    if (!cancelled && shouldDismissDialogSheet(distance, drag.velocity)) {
      closingRef.current = true;
      // Close immediately and animate a detached, pointer-transparent clone:
      // keeping the real backdrop mounted for the slide-out would intercept
      // (and swallow) taps on the page beneath it, and a reopened dialog
      // could be closed again by the pending dismissal.
      if (drag.moved > 10) {
        const dragEndTime = event.timeStamp;
        const suppressDragClick = (click: MouseEvent) => {
          // A real next tap lands on a connected page element; only the drag's
          // own synthetic click (retargeted to the removed backdrop/clone) is eaten.
          const target = click.target as Node | null;
          if (target?.isConnected && !(target instanceof Element && target.closest('.is-sheet-dismiss-clone'))) {
            document.removeEventListener('click', suppressDragClick, true);
            return;
          }
          if (!shouldSuppressDragClick(click.timeStamp, dragEndTime, click.detail)) return;
          click.preventDefault();
          click.stopPropagation();
          document.removeEventListener('click', suppressDragClick, true);
        };
        document.addEventListener('click', suppressDragClick, true);
        window.setTimeout(() => document.removeEventListener('click', suppressDragClick, true), 350);
      }
      if (node && root.current && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        const clone = root.current.cloneNode(true) as HTMLElement;
        clone.setAttribute('aria-hidden', 'true');
        clone.classList.add('is-sheet-dismiss-clone');
        clone.inert = true;
        clone.style.pointerEvents = 'none';
        clone.style.transition = 'background-color 230ms ease';
        const cloneSheet = clone.firstElementChild as HTMLElement | null;
        if (cloneSheet) {
          cloneSheet.classList.remove('is-sheet-dragging');
          cloneSheet.classList.add('is-sheet-dismissing');
          cloneSheet.style.transform = `translateY(${distance}px)`;
        }
        document.body.appendChild(clone);
        void clone.offsetHeight;
        if (cloneSheet) cloneSheet.style.transform = 'translateY(105%)';
        clone.style.backgroundColor = 'rgba(0, 0, 0, 0)';
        window.setTimeout(() => clone.remove(), 260);
      }
      onClose.current();
      return;
    }
    if (node) {
      node.classList.remove('is-sheet-dragging');
      node.classList.add('is-sheet-snapping');
      void node.offsetHeight;
      node.style.transform = 'translateY(0px)';
      window.setTimeout(() => {
        // Settled keeps entry animations disabled so snap-back is one motion.
        node.classList.remove('is-sheet-snapping');
        node.classList.add('is-sheet-settled');
        node.style.transform = '';
      }, 220);
    }
    if (root.current) root.current.style.backgroundColor = '';
  };

  return (
    <div
      ref={root}
      className={className}
      onMouseDown={event => { if (event.target === event.currentTarget) onClose.current(); }}
      onClickCapture={event => {
        if (!suppressClickRef.current) return;
        suppressClickRef.current = false;
        event.preventDefault();
        event.stopPropagation();
      }}
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={event => endDrag(event)}
      onPointerCancel={event => endDrag(event, true)}
    >
      {children}
    </div>
  );
}
