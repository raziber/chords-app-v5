import { useState } from 'react';
import './home-loading-skeletons.css';

export function showHomeLoadingSkeletons(loading: boolean, contentCount: number, hasError = false): boolean {
  return loading && contentCount === 0 && !hasError;
}

export type HomeLayoutReservation = { visit: number; count: number };

/** A cold loading visit keeps its original slot count until it ends.
 * A confirmed empty/error result does not retain empty space. */
export function nextHomeLayoutReservation(previous: HomeLayoutReservation, visit: number, loading: boolean, placeholderCount: number, contentCount: number, failed = false): HomeLayoutReservation {
  const priorCount = previous.visit === visit ? previous.count : 0;
  const count = failed || (!loading && contentCount === 0) ? 0 : loading ? Math.max(priorCount, placeholderCount) : priorCount;
  return previous.visit === visit && previous.count === count ? previous : { visit, count };
}

export function useHomeLayoutReservation(visit: number, loading: boolean, placeholderCount: number, contentCount: number, failed = false): number {
  const [reservation, setReservation] = useState<HomeLayoutReservation>({ visit, count: 0 });
  // Render-phase reconciliation: the loading and loaded grids never paint an
  // intermediate frame with a smaller slot count.
  const next = nextHomeLayoutReservation(reservation, visit, loading, placeholderCount, contentCount, failed);
  if (next !== reservation) setReservation(next);
  return failed || (!loading && contentCount === 0) ? contentCount : Math.max(contentCount, next.count);
}

export function SuggestedSkeletonRow() {
  return <div className="song-swipe-row home-loading-skeleton" aria-hidden="true">
    <div className="library-song song-swipe-content">
    <div className="song-card interactive-song-card">
      <span className="cover skeleton-fill" />
      <div className="song-card-info">
        <div className="song-card-title-wrap"><span className="skeleton-line skeleton-title" /></div>
        <div className="song-card-meta"><span className="skeleton-line skeleton-artist" /></div>
      </div>
    </div>
    </div>
  </div>;
}

export function CatalogPlaylistSkeletonCard() {
  return <div className="catalog-playlist-card home-loading-skeleton" aria-hidden="true">
    <div className="playlist-cover playlist-cover-large skeleton-fill" />
    <strong><span className="skeleton-line skeleton-title" /></strong>
    <small><span className="skeleton-line skeleton-caption" /></small>
  </div>;
}

/** Backward-compatible standalone render helpers, useful for testing the row geometry. */
export function SuggestedSkeletons({ count = 8 }: { count?: number }) {
  return <div className="song-list home-loading-skeleton" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <SuggestedSkeletonRow key={index} />)}
  </div>;
}
export function CatalogPlaylistSkeletons({ count }: { count: number }) {
  return <div className="catalog-playlist-grid home-loading-skeleton" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <CatalogPlaylistSkeletonCard key={index} />)}
  </div>;
}

/** Keep the previous successful playlist count across page loads; storage is best-effort. */
const catalogCountKey = 'chords.home.catalog-count.v1';
const validCount = (count: number): boolean => Number.isSafeInteger(count) && count >= 0 && count <= 200;
export function readCatalogPlaceholderCount(storage?: Pick<Storage, 'getItem'>): number {
  try {
    const stored = (storage ?? globalThis.localStorage)?.getItem(catalogCountKey);
    const count = Number(stored);
    if (stored != null && stored !== '' && validCount(count)) return count;
  } catch { /* localStorage may be blocked */ }
  return 4;
}
export function saveCatalogPlaceholderCount(count: number, storage?: Pick<Storage, 'setItem'>): void {
  if (!validCount(count)) return;
  try { (storage ?? globalThis.localStorage)?.setItem(catalogCountKey, String(count)); }
  catch { /* storage is only a layout hint */ }
}
