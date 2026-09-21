import { useEffect, useRef } from 'react';
import './infinite-scroll.css';

type Observer = Pick<IntersectionObserver, 'observe' | 'disconnect'>;
export type ObserverFactory = (callback: IntersectionObserverCallback, options: IntersectionObserverInit) => Observer;

/** Observes a list sentinel once and disconnects before requesting the next page. */
export function observeInfiniteScroll(target: Element, onLoad: () => void, createObserver: ObserverFactory = (callback, options) => new IntersectionObserver(callback, options)): () => void {
  let triggered = false;
  const observer = createObserver(entries => {
    if (triggered || !entries.some(entry => entry.isIntersecting)) return;
    triggered = true;
    observer.disconnect();
    onLoad();
  }, { rootMargin: '320px 0px' });
  observer.observe(target);
  return () => observer.disconnect();
}

/** Loads another page as its sentinel approaches the viewport and exposes loading progress. */
export function InfiniteScrollTrigger({ hasMore, isLoading, onLoad }: { hasMore: boolean; isLoading: boolean; onLoad: () => void }) {
  const sentinel = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!hasMore || isLoading || !sentinel.current) return;
    return observeInfiniteScroll(sentinel.current, onLoad);
  }, [hasMore, isLoading, onLoad]);

  if (!hasMore) return null;
  return <div ref={sentinel} className="infinite-scroll-trigger" role={isLoading ? 'status' : undefined} aria-hidden={isLoading ? undefined : true}>{isLoading ? 'Loading more songs…' : ''}</div>;
}
