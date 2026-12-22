/** Shared mobile bottom-sheet primitives: page scroll lock and drag dismissal. */

/** Locks the current page position while a mobile sheet is visible and restores it on dismissal. */
export function lockPageScroll(body: HTMLElement, viewport: Pick<Window, 'scrollY' | 'scrollTo'>): () => void {
  const previous = { position: body.style.position, top: body.style.top, left: body.style.left, right: body.style.right, width: body.style.width, overflow: body.style.overflow };
  const scrollY = viewport.scrollY;
  Object.assign(body.style, { position: 'fixed', top: `-${scrollY}px`, left: '0', right: '0', width: '100%', overflow: 'hidden' });
  return () => { Object.assign(body.style, previous); viewport.scrollTo(0, scrollY); };
}

export function shouldDismissSheetDrag(distance: number): boolean { return distance >= 80; }
