import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { RailChordDiagrams } from "./RailChordDiagrams";
import {
  clampShapeIndex,
  createRailExpandedChordsController,
  shouldExpandChordInRail,
  type ExpandedRailChord,
  type RailChordLookup,
} from "./railExpandedChords";
import type { ChordShape } from "../types";

const amEmbedded: ChordShape = {
  name: "A minor",
  frets: [0, 1, 2, 2, 0, -1],
  fingers: [0, 1, 3, 2, 0, 0],
  fret: 1,
};

const amBarre: ChordShape = {
  name: "A minor",
  frets: [5, 5, 5, 7, 7, 5],
  fingers: [1, 1, 1, 4, 3, 1],
  fret: 5,
  list_capos: [{ fret: 5, startString: 0, lastString: 5 }],
};

const amHigh: ChordShape = {
  name: "A minor",
  frets: [8, 10, 9, 7, -1, -1],
  fingers: [2, 4, 3, 1, 0, 0],
  fret: 7,
};

const fShape: ChordShape = {
  name: "F major",
  frets: [1, 1, 2, 3, 3, 1],
  fingers: [1, 1, 2, 4, 3, 1],
  fret: 1,
};

const bmShape1: ChordShape = {
  name: "B minor",
  frets: [2, 3, 4, 4, 2, -1],
  fingers: [1, 2, 4, 3, 1, 0],
  fret: 2,
};

const bmShape2: ChordShape = {
  name: "B minor",
  frets: [7, 7, 7, 9, 9, 7],
  fingers: [1, 1, 1, 4, 3, 1],
  fret: 7,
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

const flushMicrotasks = async () => {
  await Promise.resolve();
  await Promise.resolve();
};

describe("shouldExpandChordInRail", () => {
  it("expands inline only in the wide-desktop rail layout", () => {
    expect(shouldExpandChordInRail("rail")).toBe(true);
    expect(shouldExpandChordInRail("panel")).toBe(false);
    expect(shouldExpandChordInRail("modal")).toBe(false);
  });
});

describe("clampShapeIndex", () => {
  it("bounds indices safely for empty and populated shape lists", () => {
    expect(clampShapeIndex(3, 0)).toBe(0);
    expect(clampShapeIndex(-1, 3)).toBe(0);
    expect(clampShapeIndex(1, 3)).toBe(1);
    expect(clampShapeIndex(5, 3)).toBe(2);
  });
});

describe("createRailExpandedChordsController", () => {
  it("loads embedded shapes immediately and merges catalog shapes while keeping embedded first", async () => {
    const snapshots: ExpandedRailChord[][] = [];
    const controller = createRailExpandedChordsController((next) => snapshots.push(next));
    const request = deferred<ChordShape[]>();
    const lookup: RailChordLookup = {
      embeddedFor: (name) => (name === "Am" ? [amEmbedded] : []),
      fetchShapes: () => request.promise,
    };

    controller.toggle("Am", "Am", lookup);

    expect(controller.getEntries()).toEqual([
      { name: "Am", sourceChord: "Am", data: [amEmbedded], index: 0, loading: true },
    ]);

    request.resolve([amEmbedded, amBarre]);
    await flushMicrotasks();

    expect(controller.getEntries()).toEqual([
      {
        name: "Am",
        sourceChord: "Am",
        data: [amEmbedded, amBarre],
        index: 0,
        loading: false,
      },
    ]);
    expect(snapshots).toHaveLength(2);
  });

  it("supports multiple expanded chords in expansion order with independent async loading", async () => {
    const controller = createRailExpandedChordsController(() => undefined);
    const requests = new Map<string, ReturnType<typeof deferred<ChordShape[]>>>();
    const lookup: RailChordLookup = {
      embeddedFor: () => [],
      fetchShapes: (name) => {
        const next = deferred<ChordShape[]>();
        requests.set(name, next);
        return next.promise;
      },
    };

    controller.toggle("F", "F", lookup);
    controller.toggle("Am", "Am", lookup);

    expect(controller.getEntries().map((entry) => entry.name)).toEqual(["F", "Am"]);
    expect(controller.getEntries().every((entry) => entry.loading)).toBe(true);

    requests.get("Am")!.resolve([amEmbedded, amBarre]);
    await flushMicrotasks();

    expect(controller.getEntries()).toEqual([
      { name: "F", sourceChord: "F", data: [], index: 0, loading: true },
      { name: "Am", sourceChord: "Am", data: [amEmbedded, amBarre], index: 0, loading: false },
    ]);

    requests.get("F")!.resolve([fShape]);
    await flushMicrotasks();

    expect(controller.getEntries().map((entry) => [entry.name, entry.loading, entry.data.length])).toEqual([
      ["F", false, 1],
      ["Am", false, 2],
    ]);
  });

  it("toggles an expanded chord closed and collapses individual cards without disturbing others", async () => {
    const controller = createRailExpandedChordsController(() => undefined);
    const lookup: RailChordLookup = {
      embeddedFor: () => [],
      fetchShapes: async (name) => (name === "Am" ? [amEmbedded, amBarre] : [fShape]),
    };

    controller.toggle("Am", "Am", lookup);
    controller.toggle("F", "F", lookup);
    await flushMicrotasks();

    controller.selectVariant("Am", 1);
    expect(controller.getEntries()[0].index).toBe(1);

    controller.toggle("Am", "Am", lookup);
    expect(controller.getEntries().map((entry) => entry.name)).toEqual(["F"]);

    controller.collapse("F");
    expect(controller.getEntries()).toEqual([]);
  });

  it("falls back to embedded shapes when catalog lookup fails", async () => {
    const controller = createRailExpandedChordsController(() => undefined);
    const request = deferred<ChordShape[]>();
    const lookup: RailChordLookup = {
      embeddedFor: () => [amEmbedded],
      fetchShapes: () => request.promise,
    };

    controller.toggle("Am", "Am", lookup);
    request.reject(new Error("network error"));
    await flushMicrotasks();

    expect(controller.getEntries()).toEqual([
      { name: "Am", sourceChord: "Am", data: [amEmbedded], index: 0, loading: false },
    ]);
  });

  it("ignores stale responses after collapse or re-expand", async () => {
    const controller = createRailExpandedChordsController(() => undefined);
    const first = deferred<ChordShape[]>();
    const second = deferred<ChordShape[]>();
    let call = 0;
    const lookup: RailChordLookup = {
      embeddedFor: () => [],
      fetchShapes: () => (++call === 1 ? first.promise : second.promise),
    };

    controller.toggle("Am", "Am", lookup);
    controller.toggle("Am", "Am", lookup);
    first.resolve([amEmbedded]);
    await flushMicrotasks();
    expect(controller.getEntries()).toEqual([]);

    const stale = deferred<ChordShape[]>();
    const fresh = deferred<ChordShape[]>();
    let reexpandCall = 0;
    const reexpandLookup: RailChordLookup = {
      embeddedFor: () => [],
      fetchShapes: () => (++reexpandCall === 1 ? stale.promise : fresh.promise),
    };

    controller.toggle("Am", "Am", reexpandLookup);
    controller.collapse("Am");
    controller.toggle("Am", "Am", reexpandLookup);

    fresh.resolve([amBarre]);
    await flushMicrotasks();
    stale.resolve([amEmbedded, amHigh]);
    await flushMicrotasks();

    expect(controller.getEntries()).toEqual([
      { name: "Am", sourceChord: "Am", data: [amBarre], index: 0, loading: false },
    ]);
  });

  it("remaps expanded chords on transpose, preserves enharmonic spelling, refetches shapes, and clamps variant index", async () => {
    const controller = createRailExpandedChordsController(() => undefined);
    const catalogByChord: Record<string, ReturnType<typeof deferred<ChordShape[]>>> = {};
    const fetchLog: string[] = [];
    const lookup: RailChordLookup = {
      embeddedFor: (name) => (name === "Bm" ? [bmShape1] : []),
      fetchShapes: (name) => {
        fetchLog.push(name);
        const next = deferred<ChordShape[]>();
        catalogByChord[name] = next;
        return next.promise;
      },
    };

    controller.toggle("Am", "Am", lookup);
    controller.toggle("Bb", "Bb", lookup);
    catalogByChord["Am"].resolve([amEmbedded, amBarre, amHigh]);
    catalogByChord["Bb"].resolve([fShape]);
    await flushMicrotasks();

    controller.selectVariant("Am", 2);
    expect(controller.getEntries()[0].index).toBe(2);

    controller.transpose(2, lookup);

    expect(controller.getEntries().map((entry) => [entry.name, entry.loading, entry.index])).toEqual([
      ["Bm", true, 2],
      ["C", true, 0],
    ]);

    catalogByChord["Bm"].resolve([bmShape1, bmShape2]);
    catalogByChord["C"].resolve([fShape]);
    await flushMicrotasks();

    expect(controller.getEntries()).toEqual([
      { name: "Bm", sourceChord: "Am", data: [bmShape1, bmShape2], index: 1, loading: false },
      { name: "C", sourceChord: "Bb", data: [fShape], index: 0, loading: false },
    ]);

    // Original sourceChord "Bb" transposes to "Db" at +3 (matching uniqueSongChords), not "C#".
    controller.transpose(3, lookup);
    expect(controller.getEntries().map((entry) => entry.name)).toEqual(["Cm", "Db"]);
    expect(fetchLog.slice(-2)).toEqual(["Cm", "Db"]);
  });

  it("ignores stale pre-transpose responses even when another chord transposes into the old name", async () => {
    const controller = createRailExpandedChordsController(() => undefined);
    const oldAm = deferred<ChordShape[]>();
    const oldGm = deferred<ChordShape[]>();
    const newBm = deferred<ChordShape[]>();
    const newAm = deferred<ChordShape[]>();
    let step = 0;
    const lookup: RailChordLookup = {
      embeddedFor: () => [],
      fetchShapes: (name) => {
        step += 1;
        if (step === 1 && name === "Am") return oldAm.promise;
        if (step === 2 && name === "Gm") return oldGm.promise;
        if (name === "Bm") return newBm.promise;
        return newAm.promise;
      },
    };

    controller.toggle("Am", "Am", lookup);
    controller.toggle("Gm", "Gm", lookup);

    // +2 turns Am -> Bm and Gm -> Am while oldAm is still in flight.
    controller.transpose(2, lookup);

    oldAm.resolve([amHigh]);
    await flushMicrotasks();
    expect(controller.getEntries().find((entry) => entry.name === "Am")?.loading).toBe(true);

    newAm.resolve([amEmbedded]);
    newBm.resolve([bmShape1]);
    await flushMicrotasks();

    expect(controller.getEntries()).toEqual([
      { name: "Bm", sourceChord: "Am", data: [bmShape1], index: 0, loading: false },
      { name: "Am", sourceChord: "Gm", data: [amEmbedded], index: 0, loading: false },
    ]);
  });

  it("deduplicates enharmonic chords that transpose to the same chord name", async () => {
    const controller = createRailExpandedChordsController(() => undefined);
    const lookup: RailChordLookup = {
      embeddedFor: () => [],
      fetchShapes: async () => [fShape],
    };

    controller.toggle("C#", "C#", lookup);
    controller.toggle("Db", "Db", lookup);
    await flushMicrotasks();

    controller.transpose(1, lookup);
    await flushMicrotasks();

    expect(controller.getEntries().map((entry) => entry.name)).toEqual(["D"]);
  });

  it("resets all expanded chords on song change and ignores in-flight fetches from the previous song", async () => {
    const controller = createRailExpandedChordsController(() => undefined);
    const pending = deferred<ChordShape[]>();
    const lookup: RailChordLookup = {
      embeddedFor: () => [],
      fetchShapes: () => pending.promise,
    };

    controller.toggle("Am", "Am", lookup);
    controller.reset();

    expect(controller.getEntries()).toEqual([]);
    pending.resolve([amEmbedded]);
    await flushMicrotasks();
    expect(controller.getEntries()).toEqual([]);
  });

  it("stops notifying listeners after dispose", async () => {
    let notifications = 0;
    const controller = createRailExpandedChordsController(() => {
      notifications += 1;
    });
    const pending = deferred<ChordShape[]>();
    const lookup: RailChordLookup = {
      embeddedFor: () => [],
      fetchShapes: () => pending.promise,
    };

    controller.toggle("Am", "Am", lookup);
    expect(notifications).toBe(1);

    controller.dispose();
    pending.resolve([amEmbedded]);
    await flushMicrotasks();
    expect(notifications).toBe(1);
  });
});

describe("RailChordDiagrams", () => {
  it("renders nothing when no chords are expanded", () => {
    const markup = renderToStaticMarkup(
      createElement(RailChordDiagrams, {
        chords: [],
        onSelectVariant: () => undefined,
        onCollapse: () => undefined,
      }),
    );
    expect(markup).toBe("");
  });

  it("reuses ChordDiagram and renders variant selection, loading states, and collapse controls", () => {
    const markup = renderToStaticMarkup(
      createElement(RailChordDiagrams, {
        chords: [
          {
            name: "Am",
            sourceChord: "Am",
            data: [amEmbedded, amBarre],
            index: 0,
            loading: true,
          },
          {
            name: "F",
            sourceChord: "F",
            data: [],
            index: 0,
            loading: true,
          },
          {
            name: "G",
            sourceChord: "G",
            data: [],
            index: 0,
            loading: false,
          },
        ],
        onSelectVariant: () => undefined,
        onCollapse: () => undefined,
      }),
    );

    expect(markup).toContain('<section class="rail-chord-cards" aria-label="Expanded chord diagrams">');
    expect(markup).toContain('aria-label="Am chord diagram"');
    expect(markup).toContain("<h3>Am</h3>");
    expect(markup).toContain('<small class="chord-full-name">A minor</small>');
    expect(markup).toContain('aria-label="Collapse Am chord"');
    expect(markup).toContain('class="diagram"');
    expect(markup).toContain('aria-label="Fret diagram for Am"');
    expect(markup).toContain('aria-label="Previous Am shape"');
    expect(markup).toContain('aria-label="Next Am shape"');
    expect(markup).toContain("<span>1 / 2</span>");
    expect(markup).toContain('role="status">Loading more positions…</small>');
    expect(markup).toContain("Loading chord positions…");
    expect(markup).toContain("No fingering was supplied for this chord.");
    expect(markup.indexOf("<h3>Am</h3>")).toBeLessThan(markup.indexOf("<h3>F</h3>"));
    expect(markup.indexOf("<h3>F</h3>")).toBeLessThan(markup.indexOf("<h3>G</h3>"));
  });

  it("clamps the displayed variant when index exceeds currently available shapes while loading", () => {
    const markup = renderToStaticMarkup(
      createElement(RailChordDiagrams, {
        chords: [
          {
            name: "Bm",
            sourceChord: "Am",
            data: [bmShape1],
            index: 3,
            loading: true,
          },
        ],
        onSelectVariant: () => undefined,
        onCollapse: () => undefined,
      }),
    );

    expect(markup).toContain('aria-label="Fret diagram for Bm"');
    expect(markup).toContain("<span>1 / 1</span>");
  });
});
