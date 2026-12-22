/**
 * Lazy React hook for deterministic generative cover artwork.
 *
 * Returns a deterministic dark palette gradient immediately (safe for SSR and
 * initial paint), defers canvas rendering until the target element approaches
 * the viewport via `IntersectionObserver`, schedules rendering during browser
 * idle slices, and reuses results from the shared bounded LRU `coverCache`.
 */
import { useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import {
  coverCache,
  coverCacheKey,
  DEFAULT_COVER_SIZE,
  paletteFallbackGradient,
  scheduleCoverDataUrl,
  type CoverSeed,
} from './generativeCover';

export type GenerativeCoverResult<E extends HTMLElement = HTMLElement> = {
  ref: RefObject<E>;
  dataUrl: string | undefined;
  fallbackGradient: string;
};

/**
 * Resolves a cached or lazily-rendered generative cover data URL for `seed`.
 * When `enabled` is false (e.g. a real cover image is displayed), no observer
 * or canvas work is scheduled.
 */
export function useGenerativeCover<E extends HTMLElement = HTMLElement>(
  seed: CoverSeed,
  { size = DEFAULT_COVER_SIZE, enabled = true }: { size?: number; enabled?: boolean } = {},
): GenerativeCoverResult<E> {
  const ref = useRef<E>(null);
  const { themeId, geometryId } = seed;
  const stableSeed = useMemo<CoverSeed>(
    () => ({ themeId, geometryId }),
    [themeId, geometryId],
  );
  const dim = Math.max(16, Math.round(size));
  const key = coverCacheKey(stableSeed, dim);
  const fallbackGradient = useMemo(() => paletteFallbackGradient(stableSeed), [stableSeed]);

  const [rendered, setRendered] = useState<{ key: string; url: string } | undefined>(() => {
    if (!enabled) return undefined;
    const hit = coverCache.get(key);
    return hit ? { key, url: hit } : undefined;
  });

  const cachedNow = enabled ? coverCache.get(key) : undefined;
  const dataUrl = !enabled
    ? undefined
    : cachedNow ?? (rendered?.key === key ? rendered.url : undefined);

  useEffect(() => {
    if (!enabled) return;
    const hit = coverCache.get(key);
    if (hit) {
      setRendered((current) =>
        current?.key === key && current.url === hit ? current : { key, url: hit },
      );
      return;
    }

    let cancelled = false;
    let cancelIdle: (() => void) | undefined;

    const startRender = () => {
      if (cancelled || cancelIdle) return;
      cancelIdle = scheduleCoverDataUrl(stableSeed, dim, (url) => {
        if (!cancelled && url) {
          setRendered({ key, url });
        }
      });
    };

    const node = ref.current;
    if (node && typeof IntersectionObserver === 'function') {
      const observer = new IntersectionObserver(
        (entries) => {
          if (entries.some((entry) => entry.isIntersecting || entry.intersectionRatio > 0)) {
            observer.disconnect();
            startRender();
          }
        },
        { rootMargin: '200px' },
      );
      observer.observe(node);
      return () => {
        cancelled = true;
        observer.disconnect();
        cancelIdle?.();
      };
    }

    startRender();
    return () => {
      cancelled = true;
      cancelIdle?.();
    };
  }, [enabled, key, stableSeed, dim]);

  return { ref, dataUrl, fallbackGradient };
}
