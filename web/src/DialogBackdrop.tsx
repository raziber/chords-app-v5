/** Modal backdrop with shared keyboard, focus, scroll-lock, and mobile swipe-down dismissal. */
import { useEffect, useRef, type PointerEvent as ReactPointerEvent, type ReactNode } from 'react';
import { lockPageScroll, shouldDismissSheetDrag } from './sheetDrag';

/** Downward flick velocity (px/ms) that dismisses even on a short drag. */
export const SHEET_FLICK_VELOCITY = 0.55;

/** Whether a sheet drag release should dismiss: far enough, or flicked down. */
export function shouldDismissDialogSheet(distance: number, velocity: number): boolean {
  return shouldDismissSheetDrag(distance) || (velocity > SHEET_FLICK_VELOCITY && distance > 24);
}

/** Interactive descendants keep their own touch behavior instead of starting a sheet drag. */
export function isSheetDragTarget(target: EventTarget | null): boolean {
  if (!(target instanceof Element)) return false;
  return !target.closest('button, input, textarea, select, a, label, [contenteditable], [role="grid"], [data-no-sheet-drag]');
}

type Drag = {
  pointerId: number;
  startY: number;
  lastY: number;
  lastTime: number;
  velocity: number;
  distance: number;
  rafId: number;
};

export function DialogBackdrop({ close, children, className = 'modal-backdrop' }: { close: () => void; children: ReactNode; className?: string }) {
  const root = useRef<HTMLDivElement>(null);
  const dragRef = useRef<Drag | null>(null);
  const closingRef = useRef(false);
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
    return () => { document.removeEventListener('keydown', onKeyDown); unlock(); if (previous?.isConnected) previous.focus({ preventScroll: true }); };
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
    // A scrolled sheet scrolls its content back first; drag only from the top.
    if (node.scrollTop > 0) return;
    dragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
      distance: 0,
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
    drag.distance = Math.max(0, event.clientY - drag.startY);
    if (!drag.rafId) drag.rafId = window.requestAnimationFrame(applyDragTransform);
  };

  const endDrag = (event: ReactPointerEvent, cancelled = false) => {
    const drag = dragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    dragRef.current = null;
    if (drag.rafId) window.cancelAnimationFrame(drag.rafId);
    const distance = Math.max(0, event.clientY - drag.startY);
    const node = sheet();
    if (!cancelled && shouldDismissDialogSheet(distance, drag.velocity)) {
      closingRef.current = true;
      if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
        onClose.current();
        return;
      }
      node.style.transform = `translateY(${distance}px)`;
      node.classList.remove('is-sheet-dragging');
      node.classList.add('is-sheet-dismissing');
      void node.offsetHeight;
      node.style.transform = 'translateY(105%)';
      if (root.current) root.current.style.backgroundColor = 'rgba(0, 0, 0, 0)';
      window.setTimeout(() => onClose.current(), 240);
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
      onPointerDown={startDrag}
      onPointerMove={moveDrag}
      onPointerUp={event => endDrag(event)}
      onPointerCancel={event => endDrag(event, true)}
    >
      {children}
    </div>
  );
}
