import './home-loading-skeletons.css';

export function showHomeLoadingSkeletons(loading: boolean, contentCount: number, hasError = false): boolean {
  return loading && contentCount === 0 && !hasError;
}

/** Keep the same grid, row and card boxes as the real Home sections. */
export function SuggestedSkeletons({ count = 8 }: { count?: number }) {
  return <div className="song-list home-loading-skeleton" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <div className="library-song song-swipe-row" key={index}>
      <div className="song-card interactive-song-card">
        <span className="cover skeleton-fill" />
        <div className="song-card-info">
          <div className="song-card-title-wrap"><span className="skeleton-line skeleton-title" /></div>
          <div className="song-card-meta"><span className="skeleton-line skeleton-artist" /></div>
        </div>
      </div>
    </div>)}
  </div>;
}

export function CatalogPlaylistSkeletons({ count }: { count: number }) {
  return <div className="catalog-playlist-grid home-loading-skeleton" aria-hidden="true">
    {Array.from({ length: count }, (_, index) => <div className="catalog-playlist-card" key={index}>
      <div className="playlist-cover playlist-cover-large skeleton-fill" />
      <strong><span className="skeleton-line skeleton-title" /></strong>
      <small><span className="skeleton-line skeleton-caption" /></small>
    </div>)}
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
