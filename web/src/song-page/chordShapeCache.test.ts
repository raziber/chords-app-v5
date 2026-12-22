import { describe, expect, it, vi } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { ShapeModal } from "./ChordShapeModal";
import {
  chordShapeCacheKey,
  createChordShapeCache,
  prefetchSongChordShapes,
  type IdleScheduler,
} from "./chordShapeCache";
import type { ChordShape } from "../types";

const eOpen: ChordShape = {
  name: "E major",
  frets: [0, 0, 1, 2, 2, 0],
  fingers: [0, 0, 1, 3, 2, 0],
  fret: 1,
};

const eBarre: ChordShape = {
  name: "E major",
  frets: [4, 5, 4, 6, 7, -1],
  fingers: [1, 2, 1, 3, 4, 0],
  fret: 4,
};

const eHigh: ChordShape = {
  name: "E major",
  frets: [7, 9, 9, 9, 7, -1],
  fingers: [1, 3, 3, 3, 1, 0],
  fret: 7,
};

const aOpen: ChordShape = {
  name: "A major",
  frets: [0, 2, 2, 2, 0, -1],
  fingers: [0, 3, 2, 1, 0, 0],
  fret: 1,
};

const b7Open: ChordShape = {
  name: "B7",
  frets: [2, 0, 2, 1, 2, -1],
  fingers: [4, 0, 3, 1, 2, 0],
  fret: 1,
};

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function createManualScheduler() {
  const queue: Array<{ run: () => void; cancelled: boolean }> = [];
  const scheduler: IdleScheduler = {
    schedule(callback) {
      const task = { run: callback, cancelled: false };
      queue.push(task);
      return () => {
        task.cancelled = true;
      };
    },
  };
  const flushNext = () => {
    while (queue.length > 0) {
      const task = queue.shift()!;
      if (!task.cancelled) {
        task.run();
        return true;
      }
    }
    return false;
  };
  const pendingCount = () => queue.filter((task) => !task.cancelled).length;
  return { scheduler, flushNext, pendingCount };
}

type ElementWithProps = ReactElement<{
  onClick?: () => void;
  disabled?: boolean;
  children?: ReactNode;
  "aria-label"?: string;
}>;

function findElements(
  node: ReactNode,
  predicate: (element: ElementWithProps) => boolean,
): ElementWithProps[] {
  const matches: ElementWithProps[] = [];
  const visit = (current: ReactNode) => {
    if (Array.isArray(current)) {
      for (const item of current) visit(item);
      return;
    }
    if (!isValidElement(current)) return;
    const element = current as ElementWithProps;
    if (predicate(element)) matches.push(element);
    visit(element.props.children);
  };
  visit(node);
  return matches;
}

describe("chordShapeCacheKey", () => {
  it("normalizes chord spacing, casing, and default Standard tuning", () => {
    expect(chordShapeCacheKey({ chord: " E ", instrument: "guitar" })).toBe(
      chordShapeCacheKey({ chord: "e", tuning: "Standard", instrument: "guitar" }),
    );
    expect(chordShapeCacheKey({ chord: "E", instrument: "guitar" })).not.toBe(
      chordShapeCacheKey({ chord: "E", instrument: "ukulele" }),
    );
    expect(chordShapeCacheKey({ chord: "E", tuning: "Drop D", instrument: "guitar" })).not.toBe(
      chordShapeCacheKey({ chord: "E", tuning: "Standard", instrument: "guitar" }),
    );
    const canonicalHalfDim = chordShapeCacheKey({ chord: "F#m7b5", instrument: "guitar" });
    expect(canonicalHalfDim).toBe("f#m7b5|guitar|standard");
    for (const variant of ["F#m7-5", "F#m7♭5", "F♯m7♭5", "F#ø7", "F#ø", "F#m7(-5)"]) {
      expect(chordShapeCacheKey({ chord: variant, instrument: "guitar" })).toBe(canonicalHalfDim);
    }
    expect(chordShapeCacheKey({ chord: "C°7", instrument: "guitar" })).toBe(
      chordShapeCacheKey({ chord: "Cdim7", instrument: "guitar" }),
    );
    expect(chordShapeCacheKey({ chord: "Co7", instrument: "guitar" })).toBe(
      chordShapeCacheKey({ chord: "Cdim7", instrument: "guitar" }),
    );
    expect(chordShapeCacheKey({ chord: "C+", instrument: "guitar" })).toBe(
      chordShapeCacheKey({ chord: "Caug", instrument: "guitar" }),
    );
    expect(chordShapeCacheKey({ chord: "CmM7", instrument: "guitar" })).toBe(
      chordShapeCacheKey({ chord: "CmMaj7", instrument: "guitar" }),
    );
  });
});

describe("createChordShapeCache", () => {
  it("uses embedded shapes immediately with no network fetch when present", () => {
    const cache = createChordShapeCache();
    const fetcher = vi.fn(async () => [eBarre]);

    const resolved = cache.resolveImmediate({ chord: "E", instrument: "guitar" }, [eOpen, eBarre]);

    expect(resolved).toEqual({
      shapes: [eOpen, eBarre],
      needsFetch: false,
    });
    expect(fetcher).not.toHaveBeenCalled();
  });

  it("ignores malformed embedded shapes and requires fetch when no valid frets exist", () => {
    const cache = createChordShapeCache();

    const resolved = cache.resolveImmediate({ chord: "E", instrument: "guitar" }, [
      { name: "broken", frets: [] },
    ]);

    expect(resolved).toEqual({ shapes: [], needsFetch: true });
  });

  it("merges embedded shapes with already-cached catalog shapes synchronously without fetching", () => {
    const cache = createChordShapeCache();
    cache.set({ chord: "E", instrument: "guitar" }, [eOpen, eBarre, eHigh]);

    const resolved = cache.resolveImmediate({ chord: "E", instrument: "guitar" }, [eOpen]);

    expect(resolved).toEqual({
      shapes: [eOpen, eBarre, eHigh],
      needsFetch: false,
    });
  });

  it("caches fetched shapes in memory so repeat opens hit cache without a network request", async () => {
    const cache = createChordShapeCache();
    const fetcher = vi.fn(async () => [eOpen, eBarre]);

    expect(cache.resolveImmediate({ chord: "E", instrument: "guitar" })).toEqual({
      shapes: [],
      needsFetch: true,
    });

    const first = await cache.load({ chord: "E", instrument: "guitar" }, fetcher);
    expect(first).toEqual([eOpen, eBarre]);
    expect(fetcher).toHaveBeenCalledTimes(1);

    // Repeat open resolves synchronously from cache with zero network requests.
    const immediate = cache.resolveImmediate({
      chord: " e ",
      tuning: "Standard",
      instrument: "guitar",
    });
    expect(immediate).toEqual({
      shapes: [eOpen, eBarre],
      needsFetch: false,
    });

    const second = await cache.load(
      { chord: "E", tuning: "Standard", instrument: "guitar" },
      fetcher,
    );
    expect(second).toEqual([eOpen, eBarre]);
    expect(fetcher).toHaveBeenCalledTimes(1);
  });

  it("deduplicates concurrent in-flight fetches for the same chord", async () => {
    const cache = createChordShapeCache();
    const request = deferred<ChordShape[]>();
    const fetcher = vi.fn(() => request.promise);

    const p1 = cache.load({ chord: "E", instrument: "guitar" }, fetcher);
    const p2 = cache.load({ chord: "E", tuning: "Standard", instrument: "guitar" }, fetcher);

    expect(p1).toBe(p2);
    expect(fetcher).toHaveBeenCalledTimes(1);

    request.resolve([eOpen, eBarre]);
    expect(await Promise.all([p1, p2])).toEqual([
      [eOpen, eBarre],
      [eOpen, eBarre],
    ]);
  });

  it("does not cache rejected fetches so a subsequent open can retry", async () => {
    const cache = createChordShapeCache();
    const fetcher = vi
      .fn<() => Promise<ChordShape[]>>()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce([aOpen]);

    await expect(cache.load({ chord: "A", instrument: "guitar" }, fetcher)).rejects.toThrow(
      "offline",
    );
    expect(cache.has({ chord: "A", instrument: "guitar" })).toBe(false);

    const retry = await cache.load({ chord: "A", instrument: "guitar" }, fetcher);
    expect(retry).toEqual([aOpen]);
    expect(fetcher).toHaveBeenCalledTimes(2);
  });

  it("evicts least recently used entries and ignores stale writes after clear", async () => {
    const cache = createChordShapeCache(2);
    cache.set({ chord: "E", instrument: "guitar" }, [eOpen]);
    cache.set({ chord: "A", instrument: "guitar" }, [aOpen]);
    // Touch E so A is evicted next.
    expect(cache.get({ chord: "E", instrument: "guitar" })).toEqual([eOpen]);
    cache.set({ chord: "B7", instrument: "guitar" }, [b7Open]);

    expect(cache.size()).toBe(2);
    expect(cache.has({ chord: "A", instrument: "guitar" })).toBe(false);
    expect(cache.has({ chord: "E", instrument: "guitar" })).toBe(true);
    expect(cache.has({ chord: "B7", instrument: "guitar" })).toBe(true);

    const pending = deferred<ChordShape[]>();
    const loadPromise = cache.load({ chord: "G", instrument: "guitar" }, () => pending.promise);
    cache.clear();
    expect(cache.size()).toBe(0);

    pending.resolve([eOpen]);
    await loadPromise;
    expect(cache.has({ chord: "G", instrument: "guitar" })).toBe(false);
  });
});

describe("prefetchSongChordShapes", () => {
  it("skips scheduling and fetching when all song chords already have embedded shapes", () => {
    const cache = createChordShapeCache();
    const manual = createManualScheduler();
    const fetchShapes = vi.fn(async () => [eOpen]);

    const cancel = prefetchSongChordShapes({
      chords: ["E", "A"],
      embeddedShapes: { E: [eOpen], A: [aOpen] },
      instrument: "guitar",
      cache,
      fetchShapes,
      scheduler: manual.scheduler,
    });

    expect(manual.pendingCount()).toBe(0);
    expect(fetchShapes).not.toHaveBeenCalled();
    cancel();
  });

  it("matches embedded canonical shapes for half-diminished variants without fetching", () => {
    const cache = createChordShapeCache();
    const manual = createManualScheduler();
    const fetchShapes = vi.fn(async () => [eOpen]);

    const cancel = prefetchSongChordShapes({
      chords: ["F#m7-5", "F#ø7", "F#ø"],
      embeddedShapes: { "F#m7b5": [eOpen] },
      instrument: "guitar",
      cache,
      fetchShapes,
      scheduler: manual.scheduler,
    });

    expect(manual.pendingCount()).toBe(0);
    expect(fetchShapes).not.toHaveBeenCalled();
    cancel();
  });

  it("prefetches only uncached chords without embedded shapes lazily one per idle turn and dedupes", async () => {
    const cache = createChordShapeCache();
    cache.set({ chord: "A", instrument: "guitar" }, [aOpen]);
    const manual = createManualScheduler();
    const requests = new Map<string, ReturnType<typeof deferred<ChordShape[]>>>();
    const fetchShapes = vi.fn((chord: string) => {
      const next = deferred<ChordShape[]>();
      requests.set(chord, next);
      return next.promise;
    });

    const cancel = prefetchSongChordShapes({
      chords: ["E", "A", "B7", "B7", "G"],
      embeddedShapes: { E: [eOpen] },
      instrument: "guitar",
      cache,
      fetchShapes,
      scheduler: manual.scheduler,
    });

    // Idle turn is queued, but no network request fires until idle.
    expect(fetchShapes).not.toHaveBeenCalled();
    expect(manual.pendingCount()).toBe(1);

    // First idle turn fetches B7 only (E is embedded, A is cached, duplicate B7 deduped).
    expect(manual.flushNext()).toBe(true);
    expect(fetchShapes).toHaveBeenCalledTimes(1);
    expect(fetchShapes).toHaveBeenCalledWith("B7");

    // A user opening B7 while prefetch is in flight shares the same request.
    const userLoad = cache.load({ chord: "B7", instrument: "guitar" }, () => fetchShapes("B7"));
    expect(fetchShapes).toHaveBeenCalledTimes(1);

    requests.get("B7")!.resolve([b7Open]);
    expect(await userLoad).toEqual([b7Open]);

    // Next idle turn is queued for G.
    await vi.waitFor(() => expect(manual.pendingCount()).toBe(1));
    expect(manual.flushNext()).toBe(true);
    expect(fetchShapes).toHaveBeenCalledTimes(2);
    expect(fetchShapes).toHaveBeenLastCalledWith("G");

    requests.get("G")!.resolve([eBarre]);
    await vi.waitFor(() => expect(cache.has({ chord: "G", instrument: "guitar" })).toBe(true));

    expect(cache.resolveImmediate({ chord: "B7", instrument: "guitar" })).toEqual({
      shapes: [b7Open],
      needsFetch: false,
    });
    expect(cache.resolveImmediate({ chord: "G", instrument: "guitar" })).toEqual({
      shapes: [eBarre],
      needsFetch: false,
    });
    expect(manual.pendingCount()).toBe(0);
    cancel();
  });

  it("cancels pending idle prefetch work cleanly and swallows transient prefetch errors", async () => {
    const cache = createChordShapeCache();
    const manual = createManualScheduler();
    const fetchShapes = vi
      .fn<(chord: string) => Promise<ChordShape[]>>()
      .mockRejectedValueOnce(new Error("network blip"))
      .mockResolvedValueOnce([b7Open]);

    const cancel = prefetchSongChordShapes({
      chords: ["A", "B7", "G"],
      instrument: "guitar",
      cache,
      fetchShapes,
      scheduler: manual.scheduler,
    });

    // First turn fails silently and queues next chord.
    manual.flushNext();
    await vi.waitFor(() => expect(manual.pendingCount()).toBe(1));
    expect(fetchShapes).toHaveBeenCalledWith("A");
    expect(cache.has({ chord: "A", instrument: "guitar" })).toBe(false);

    // Cancelling prevents B7 and G from ever fetching.
    cancel();
    expect(manual.flushNext()).toBe(false);
    expect(fetchShapes).toHaveBeenCalledTimes(1);
  });
});

describe("ShapeModal", () => {
  it("renders chord diagram immediately with no bottom loading message markup", () => {
    const markup = renderToStaticMarkup(
      createElement(ShapeModal, {
        title: "E",
        shapes: [eOpen, eBarre, eHigh],
        index: 0,
        loading: false,
        select: () => undefined,
        close: () => undefined,
      }),
    );

    expect(markup).toContain('aria-label="Fret diagram for E"');
    expect(markup).toContain("1 / 3");
    expect(markup).not.toContain("chord-shape-status");
    expect(markup).not.toContain("Loading more positions");
    expect(markup).not.toContain("Loading chord positions");
    expect(markup).not.toContain('role="status"');
  });

  it("never renders a bottom loading banner even if loading is true while shapes are present", () => {
    const markup = renderToStaticMarkup(
      createElement(ShapeModal, {
        title: "E",
        shapes: [eOpen, eBarre],
        index: 0,
        loading: true,
        select: () => undefined,
        close: () => undefined,
      }),
    );

    expect(markup).toContain('aria-label="Fret diagram for E"');
    expect(markup).not.toContain("chord-shape-status");
    expect(markup).not.toContain("Loading more positions");
    expect(markup).not.toContain("Loading chord positions");
    expect(markup).not.toContain('role="status"');
    expect(markup).not.toContain("chord-diagram-placeholder");
  });

  it("renders only a subtle inline diagram placeholder when truly no data yet, with no bottom loading message", () => {
    const markup = renderToStaticMarkup(
      createElement(ShapeModal, {
        title: "E",
        shapes: [],
        index: 0,
        loading: true,
        select: () => undefined,
        close: () => undefined,
      }),
    );

    expect(markup).toContain('class="chord-diagram-slot" aria-busy="true"');
    expect(markup).toContain('class="chord-diagram-placeholder"');
    expect(markup).not.toContain("chord-shape-status");
    expect(markup).not.toContain("Loading more positions");
    expect(markup).not.toContain("Loading chord positions");
    expect(markup).not.toContain('role="status"');
  });

  it("pages variants prev/next synchronously from the cached list and wraps around", () => {
    let index = 0;
    const select = vi.fn((next: number) => {
      index = next;
    });
    const shapes = [eOpen, eBarre, eHigh];

    const renderButtons = () => {
      const tree = ShapeModal({
        title: "E",
        shapes,
        index,
        loading: false,
        select,
        close: () => undefined,
      });
      const prev = findElements(
        tree,
        (el) => el.type === "button" && el.props["aria-label"] === "Previous shape",
      )[0];
      const next = findElements(
        tree,
        (el) => el.type === "button" && el.props["aria-label"] === "Next shape",
      )[0];
      return { prev, next };
    };

    let buttons = renderButtons();
    expect(buttons.prev.props.disabled).toBe(false);
    expect(buttons.next.props.disabled).toBe(false);
    buttons.prev.props.onClick?.();
    expect(index).toBe(2);
    buttons = renderButtons();
    buttons.next.props.onClick?.();
    expect(index).toBe(0);
    buttons = renderButtons();

    buttons.next.props.onClick?.();
    expect(index).toBe(1);

    buttons = renderButtons();
    expect(buttons.prev.props.disabled).toBe(false);
    expect(buttons.next.props.disabled).toBe(false);

    buttons.next.props.onClick?.();
    expect(index).toBe(2);

    buttons = renderButtons();
    expect(buttons.prev.props.disabled).toBe(false);
    expect(buttons.next.props.disabled).toBe(false);
    buttons.next.props.onClick?.();
    expect(index).toBe(0);

    buttons = renderButtons();
    buttons.prev.props.onClick?.();
    expect(index).toBe(2);
    expect(select).toHaveBeenCalledTimes(6);
  });
});
