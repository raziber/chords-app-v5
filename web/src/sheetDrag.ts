/** Shared mobile bottom-sheet primitives: page scroll lock and drag dismissal. */

/** Locks the current page position while a mobile sheet is visible and restores it on dismissal. */
export function lockPageScroll(body: HTMLElement, viewport: Pick<Window, 'scrollY' | 'scrollTo'>): () => void {
  const previous = { position: body.style.position, top: body.style.top, left: body.style.left, right: body.style.right, width: body.style.width, overflow: body.style.overflow };
  const scrollY = viewport.scrollY;
  Object.assign(body.style, { position: 'fixed', top: `-${scrollY}px`, left: '0', right: '0', width: '100%', overflow: 'hidden' });
  return () => { Object.assign(body.style, previous); viewport.scrollTo(0, scrollY); };
}

export function shouldDismissSheetDrag(distance: number): boolean { return distance >= 80; }

/**
 * Claims a sheet drag gesture from the browser. Pointer events alone do not:
 * Chrome treats an unclaimed touch swipe as a scroll/fling and swallows the
 * click of the user's next tap (~250ms window), so the first tap after
 * swipe-closing a sheet does nothing. preventDefault on touchmove/touchend
 * while a real drag is in progress stops that; plain taps are untouched.
 */
export function claimSheetDragTouch(element: HTMLElement | null, dragMoved: () => boolean): () => void {
  if (!element) return () => {};
  const claim = (event: TouchEvent) => { if (dragMoved()) event.preventDefault(); };
  element.addEventListener('touchmove', claim, { passive: false });
  element.addEventListener('touchend', claim, { passive: false });
  return () => {
    element.removeEventListener('touchmove', claim);
    element.removeEventListener('touchend', claim);
  };
}
