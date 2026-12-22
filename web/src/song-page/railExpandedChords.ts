/**
 * Coordinates inline expanded chord diagram cards inside the wide-desktop right rail.
 *
 * Invariants:
 * - Expanded chords stay in insertion (expansion) order so opening another chord does
 *   not shift already-visible cards.
 * - Each expanded chord fetches catalog shapes independently with a per-chord lookup ID
 *   and controller generation so stale or post-collapse/post-reset responses are ignored.
 * - Transposition remaps each expanded chord from its original song-sheet spelling
 *   (`sourceChord`) so enharmonic spellings stay synchronized with the CHORDS strip,
 *   refetches shapes for renamed chords, and preserves each chord's selected variant
 *   index clamped once the new shape list settles.
 * - Failed catalog fetches keep embedded song shapes and clear loading state.
 */
import type { MetronomePresentation } from "../Metronome";
import { displayChordName } from "../music";
import { mergeChordShapes } from "./songPageUtils";
import type { ChordShape } from "../types";

export type ExpandedRailChord = {
  /** Current displayed (possibly transposed) chord name. */
  name: string;
  /** Original untransposed chord spelling from the song sheet. */
  sourceChord: string;
  /** Merged embedded + catalog shapes (embedded shapes first). */
  data: ChordShape[];
  /** Selected shape index; clamped to the available range when shapes settle. */
  index: number;
  /** True while catalog shapes are still being fetched for this chord. */
  loading: boolean;
};

export type RailChordLookup = {
  /** Embedded shapes from the active song for the given chord name. */
  embeddedFor: (name: string) => ChordShape[];
  /** Fetches catalog shapes for the given chord name. */
  fetchShapes: (name: string) => Promise<ChordShape[]>;
};

export type RailExpandedChordsController = {
  /** Current expanded rail chords in expansion order. */
  getEntries: () => ExpandedRailChord[];
  /** Expands a chord or collapses it when already expanded. */
  toggle: (name: string, sourceChord: string, lookup: RailChordLookup) => void;
  /** Collapses a single expanded chord by its current name. */
  collapse: (name: string) => void;
  /** Selects a shape variant index for an expanded chord, clamped to loaded shapes. */
  selectVariant: (name: string, index: number) => void;
  /** Remaps expanded chords to a new transpose step count and refetches changed chords. */
  transpose: (nextSteps: number, lookup: RailChordLookup) => void;
  /** Clears all expanded chords and invalidates in-flight lookups (used on song change). */
  reset: () => void;
  /** Invalidates in-flight lookups on unmount without notifying listeners. */
  dispose: () => void;
};

/** Clamps a shape variant index to the valid bounds for the given shape count. */
export function clampShapeIndex(index: number, count: number): number {
  if (count <= 0) return 0;
  return Math.max(0, Math.min(index, count - 1));
}

/** Rail tokens expand inline only in the wide-desktop (>=1024px) rail layout. */
export function shouldExpandChordInRail(presentation: MetronomePresentation): boolean {
  return presentation === "rail";
}

/** Creates a controller managing multiple independently loaded rail chord cards. */
export function createRailExpandedChordsController(
  onChange: (entries: ExpandedRailChord[]) => void,
): RailExpandedChordsController {
  let entries: ExpandedRailChord[] = [];
  let generation = 0;
  let nextLookupId = 0;
  let activeLookups = new Map<string, number>();

  const emit = (next: ExpandedRailChord[]) => {
    entries = next;
    onChange(entries);
  };

  const startLookup = (
    name: string,
    embedded: ChordShape[],
    lookupId: number,
    runGeneration: number,
    fetchShapes: RailChordLookup["fetchShapes"],
  ) => {
    void fetchShapes(name).then(
      (catalog) => {
        if (runGeneration !== generation || activeLookups.get(name) !== lookupId) return;
        activeLookups.delete(name);
        const merged = mergeChordShapes(embedded, catalog);
        emit(
          entries.map((entry) =>
            entry.name === name
              ? {
                  ...entry,
                  data: merged,
                  index: clampShapeIndex(entry.index, merged.length),
                  loading: false,
                }
              : entry,
          ),
        );
      },
      () => {
        if (runGeneration !== generation || activeLookups.get(name) !== lookupId) return;
        activeLookups.delete(name);
        emit(
          entries.map((entry) =>
            entry.name === name
              ? {
                  ...entry,
                  index: clampShapeIndex(entry.index, entry.data.length),
                  loading: false,
                }
              : entry,
          ),
        );
      },
    );
  };

  return {
    getEntries: () => entries,

    toggle(rawName, sourceChord, lookup) {
      const name = displayChordName(rawName);
      if (entries.some((entry) => entry.name === name)) {
        activeLookups.delete(name);
        emit(entries.filter((entry) => entry.name !== name));
        return;
      }
      const embedded = lookup.embeddedFor(name);
      const lookupId = ++nextLookupId;
      const runGeneration = generation;
      activeLookups.set(name, lookupId);
      emit([
        ...entries,
        {
          name,
          sourceChord,
          data: mergeChordShapes(embedded, []),
          index: 0,
          loading: true,
        },
      ]);
      startLookup(name, embedded, lookupId, runGeneration, lookup.fetchShapes);
    },

    collapse(rawName) {
      const name = displayChordName(rawName);
      if (!entries.some((entry) => entry.name === name)) return;
      activeLookups.delete(name);
      emit(entries.filter((entry) => entry.name !== name));
    },

    selectVariant(rawName, index) {
      const name = displayChordName(rawName);
      let changed = false;
      const next = entries.map((entry) => {
        if (entry.name !== name) return entry;
        const clamped = clampShapeIndex(index, entry.data.length);
        if (clamped === entry.index) return entry;
        changed = true;
        return { ...entry, index: clamped };
      });
      if (changed) emit(next);
    },

    transpose(nextSteps, lookup) {
      if (entries.length === 0) return;
      const runGeneration = generation;
      const seen = new Set<string>();
      const nextLookups = new Map<string, number>();
      const pendingFetches: { name: string; embedded: ChordShape[]; lookupId: number }[] = [];
      const nextEntries: ExpandedRailChord[] = [];
      let changed = false;

      for (const entry of entries) {
        const nextName = displayChordName(entry.sourceChord, nextSteps);
        if (seen.has(nextName)) {
          changed = true;
          continue;
        }
        seen.add(nextName);

        if (nextName === entry.name) {
          const existingLookup = activeLookups.get(entry.name);
          if (existingLookup !== undefined) nextLookups.set(entry.name, existingLookup);
          nextEntries.push(entry);
          continue;
        }

        changed = true;
        const embedded = lookup.embeddedFor(nextName);
        const lookupId = ++nextLookupId;
        nextLookups.set(nextName, lookupId);
        nextEntries.push({
          name: nextName,
          sourceChord: entry.sourceChord,
          data: mergeChordShapes(embedded, []),
          index: entry.index,
          loading: true,
        });
        pendingFetches.push({ name: nextName, embedded, lookupId });
      }

      if (!changed) return;
      activeLookups = nextLookups;
      emit(nextEntries);
      for (const item of pendingFetches) {
        startLookup(item.name, item.embedded, item.lookupId, runGeneration, lookup.fetchShapes);
      }
    },

    reset() {
      generation += 1;
      activeLookups.clear();
      if (entries.length > 0) emit([]);
    },

    dispose() {
      generation += 1;
      activeLookups.clear();
    },
  };
}
