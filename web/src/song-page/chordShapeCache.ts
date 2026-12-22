/**
 * Bounded in-memory LRU cache and background prefetcher for chord shapes.
 *
 * Invariants:
 * - Cache keys normalize chord name, instrument, and tuning to match the
 *   backend `/chord-shapes` lookup key so repeat opens and cross-song hits
 *   reuse the same variant list.
 * - Valid embedded shapes from the loaded song payload resolve synchronously
 *   without issuing a network request.
 * - Concurrent fetches for the same key share one in-flight promise.
 * - Failed fetches are not cached so subsequent attempts can recover.
 * - Cache contents stay strictly in memory and are cleared on sign-out or
 *   session expiration.
 */
import { canonicalChordShapeName } from "../music";
import { lookupEmbeddedShapes, mergeChordShapes } from "./songPageUtils";
import type { ChordShape, Instrument } from "../types";

export const DEFAULT_CHORD_SHAPE_CACHE_MAX_ENTRIES = 200;

export type ChordShapeLookupKey = {
  chord: string;
  tuning?: string;
  instrument: Instrument;
};

export type ChordShapeFetcher = (chord: string) => Promise<ChordShape[]>;

export type ResolvedChordShapes = {
  /** Shapes immediately available for rendering without waiting on the network. */
  shapes: ChordShape[];
  /** True only when no embedded or cached shapes exist and a network lookup is needed. */
  needsFetch: boolean;
};

export type ChordShapeCache = {
  /** Synchronous cache lookup; updates LRU recency on hit. */
  get: (params: ChordShapeLookupKey) => ChordShape[] | undefined;
  /** Returns true when shapes for this key are already cached. */
  has: (params: ChordShapeLookupKey) => boolean;
  /** Stores sanitized shapes under the normalized key. */
  set: (params: ChordShapeLookupKey, shapes: ChordShape[]) => ChordShape[];
  /**
   * Resolves a chord synchronously from embedded song shapes or the cache.
   * When valid embedded shapes exist, no network request is required.
   */
  resolveImmediate: (
    params: ChordShapeLookupKey,
    embedded?: ChordShape[],
  ) => ResolvedChordShapes;
  /**
   * Loads catalog shapes from cache, joins an existing in-flight request, or
   * invokes `fetcher` once and caches the sanitized result.
   */
  load: (
    params: ChordShapeLookupKey,
    fetcher: () => Promise<ChordShape[]>,
  ) => Promise<ChordShape[]>;
  /** Clears all cached entries and invalidates in-flight cache writes. */
  clear: () => void;
  /** Current number of cached chord entries. */
  size: () => number;
};

export type IdleScheduler = {
  /** Schedules a low-priority idle callback and returns a cancel handle. */
  schedule: (callback: () => void) => () => void;
};

export type PrefetchChordShapesOptions = {
  chords: string[];
  embeddedShapes?: Record<string, ChordShape[]>;
  tuning?: string;
  instrument: Instrument;
  cache?: ChordShapeCache;
  fetchShapes: ChordShapeFetcher;
  scheduler?: IdleScheduler;
};

/** Builds a normalized cache key matching the backend `/chord-shapes` lookup dimensions. */
export function chordShapeCacheKey({
  chord,
  tuning,
  instrument,
}: ChordShapeLookupKey): string {
  const normalizedChord = canonicalChordShapeName(chord).toLocaleLowerCase("en-US");
  const normalizedTuning = (tuning?.trim() || "Standard")
    .toLocaleLowerCase("en-US")
    .replace(/\s+/g, " ");
  return `${normalizedChord}|${instrument}|${normalizedTuning}`;
}

/** Creates an isolated bounded LRU cache with in-flight request deduplication. */
export function createChordShapeCache(
  maxEntries = DEFAULT_CHORD_SHAPE_CACHE_MAX_ENTRIES,
): ChordShapeCache {
  const cap = Math.max(1, Math.floor(maxEntries));
  const entries = new Map<string, ChordShape[]>();
  const inFlight = new Map<string, Promise<ChordShape[]>>();
  let generation = 0;

  const getByKey = (key: string): ChordShape[] | undefined => {
    const found = entries.get(key);
    if (found === undefined) return undefined;
    entries.delete(key);
    entries.set(key, found);
    return found;
  };

  const setByKey = (key: string, shapes: ChordShape[]): ChordShape[] => {
    const sanitized = mergeChordShapes(shapes, []);
    entries.delete(key);
    entries.set(key, sanitized);
    while (entries.size > cap) {
      const oldest = entries.keys().next().value;
      if (oldest === undefined) break;
      entries.delete(oldest);
    }
    return sanitized;
  };

  const get = (params: ChordShapeLookupKey): ChordShape[] | undefined =>
    getByKey(chordShapeCacheKey(params));

  return {
    get,

    has(params) {
      return entries.has(chordShapeCacheKey(params));
    },

    set(params, shapes) {
      return setByKey(chordShapeCacheKey(params), shapes);
    },

    resolveImmediate(params, embedded = []) {
      const validEmbedded = mergeChordShapes(embedded, []);
      const cached = get(params);
      if (validEmbedded.length > 0) {
        return {
          shapes: cached ? mergeChordShapes(validEmbedded, cached) : validEmbedded,
          needsFetch: false,
        };
      }
      if (cached !== undefined) {
        return { shapes: cached, needsFetch: false };
      }
      if (!params.chord.trim()) {
        return { shapes: [], needsFetch: false };
      }
      return { shapes: [], needsFetch: true };
    },

    load(params, fetcher) {
      const key = chordShapeCacheKey(params);
      const cached = getByKey(key);
      if (cached !== undefined) return Promise.resolve(cached);

      const existing = inFlight.get(key);
      if (existing) return existing;

      const startGeneration = generation;
      let rawPromise: Promise<ChordShape[]>;
      try {
        rawPromise = Promise.resolve(fetcher());
      } catch (error) {
        return Promise.reject(error);
      }
      const request = rawPromise
        .then((raw) => {
          const sanitized = mergeChordShapes(Array.isArray(raw) ? raw : [], []);
          if (generation === startGeneration) {
            setByKey(key, sanitized);
          }
          return sanitized;
        })
        .finally(() => {
          if (inFlight.get(key) === request) {
            inFlight.delete(key);
          }
        });

      inFlight.set(key, request);
      return request;
    },

    clear() {
      generation += 1;
      entries.clear();
      inFlight.clear();
    },

    size: () => entries.size,
  };
}

export const chordShapeCache = createChordShapeCache();

function defaultIdleScheduler(): IdleScheduler {
  return {
    schedule(callback) {
      if (typeof globalThis !== "undefined") {
        const win = globalThis as typeof globalThis & {
          requestIdleCallback?: (cb: () => void, options?: { timeout: number }) => number;
          cancelIdleCallback?: (id: number) => void;
        };
        if (typeof win.requestIdleCallback === "function") {
          const id = win.requestIdleCallback(() => callback(), { timeout: 2000 });
          return () => {
            win.cancelIdleCallback?.(id);
          };
        }
      }
      const timer = setTimeout(callback, 150);
      return () => clearTimeout(timer);
    },
  };
}

/**
 * Prefetches catalog shapes for song chords that lack embedded shapes and are
 * not yet cached. Runs lazily one chord per idle turn and returns a cancel
 * callback for effect cleanup.
 */
export function prefetchSongChordShapes({
  chords,
  embeddedShapes,
  tuning,
  instrument,
  cache = chordShapeCache,
  fetchShapes,
  scheduler = defaultIdleScheduler(),
}: PrefetchChordShapesOptions): () => void {
  const seenKeys = new Set<string>();
  const pending: string[] = [];

  for (const chord of chords) {
    const trimmed = chord.trim();
    if (!trimmed) continue;
    const params: ChordShapeLookupKey = { chord: trimmed, tuning, instrument };
    const key = chordShapeCacheKey(params);
    if (seenKeys.has(key)) continue;
    seenKeys.add(key);
    if (!cache.resolveImmediate(params, lookupEmbeddedShapes(embeddedShapes, trimmed)).needsFetch) continue;
    pending.push(trimmed);
  }

  if (pending.length === 0) return () => undefined;

  let cancelled = false;
  let cancelScheduled: (() => void) | undefined;
  let cursor = 0;

  const scheduleNext = () => {
    if (cancelled || cursor >= pending.length) return;
    cancelScheduled = scheduler.schedule(() => {
      cancelScheduled = undefined;
      void runNext();
    });
  };

  const runNext = async () => {
    while (!cancelled && cursor < pending.length) {
      const chord = pending[cursor++];
      const params: ChordShapeLookupKey = { chord, tuning, instrument };
      if (cache.has(params)) continue;
      try {
        await cache.load(params, () => fetchShapes(chord));
      } catch {
        // Background prefetch is best-effort; user-triggered opens can still retry.
      }
      if (!cancelled && cursor < pending.length) {
        scheduleNext();
      }
      return;
    }
  };

  scheduleNext();

  return () => {
    cancelled = true;
    cancelScheduled?.();
    cancelScheduled = undefined;
  };
}
