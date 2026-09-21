import { describe, expect, it, vi } from 'vitest';
import { observeInfiniteScroll } from './InfiniteScrollTrigger';

describe('observeInfiniteScroll', () => {
  it('loads once when the sentinel approaches the viewport', () => {
    const load = vi.fn();
    const observe = vi.fn();
    const disconnect = vi.fn();
    let notify: IntersectionObserverCallback | undefined;
    const target = {} as Element;

    const cleanup = observeInfiniteScroll(target, load, (callback, options) => {
      notify = callback;
      expect(options.rootMargin).toBe('320px 0px');
      return { observe, disconnect };
    });

    expect(observe).toHaveBeenCalledWith(target);
    notify?.([{ isIntersecting: false } as IntersectionObserverEntry], {} as IntersectionObserver);
    notify?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    notify?.([{ isIntersecting: true } as IntersectionObserverEntry], {} as IntersectionObserver);
    expect(load).toHaveBeenCalledOnce();
    expect(disconnect).toHaveBeenCalledOnce();

    cleanup();
    expect(disconnect).toHaveBeenCalledTimes(2);
  });
});
