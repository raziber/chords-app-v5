import { describe, expect, it } from "vitest";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import {
  decodeStrumStroke,
  deriveCountLabels,
  describeStrummingPattern,
  normalizeStrummingPattern,
  normalizeStrummingPatterns,
  STRUM_CODE,
  strummingPlayButtonLabel,
  StrummingPatterns,
} from "./StrummingPatterns";
import type { StrummingPattern } from "../types";

const chorusEighths: StrummingPattern = {
  part: "Chorus",
  denominator: 8,
  bpm: 70,
  is_triplet: false,
  measures: [1, 202, 1, 101, 202, 101, 1, 101],
};

describe("deriveCountLabels", () => {
  it("derives standard 4/4 quarter, eighth, and sixteenth count labels and beat groups", () => {
    expect(deriveCountLabels(4, false)).toEqual({
      labels: ["1", "2", "3", "4"],
      beatSize: 1,
    });
    expect(deriveCountLabels(8, false)).toEqual({
      labels: ["1", "&", "2", "&", "3", "&", "4", "&"],
      beatSize: 2,
    });
    expect(deriveCountLabels(16, false)).toEqual({
      labels: ["1", "e", "&", "a", "2", "e", "&", "a", "3", "e", "&", "a", "4", "e", "&", "a"],
      beatSize: 4,
    });
  });

  it("derives triplet feel count labels for 6, 9, and 12 slots when is_triplet is true", () => {
    expect(deriveCountLabels(6, true)).toEqual({
      labels: ["1", "&", "a", "2", "&", "a"],
      beatSize: 3,
    });
    expect(deriveCountLabels(9, true)).toEqual({
      labels: ["1", "&", "a", "2", "&", "a", "3", "&", "a"],
      beatSize: 3,
    });
    expect(deriveCountLabels(12, true)).toEqual({
      labels: ["1", "&", "a", "2", "&", "a", "3", "&", "a", "4", "&", "a"],
      beatSize: 3,
    });
  });

  it("derives non-triplet 3/4 feel labels for 6 and 12 slots and falls back safely for unusual denominators", () => {
    expect(deriveCountLabels(6, false)).toEqual({
      labels: ["1", "&", "2", "&", "3", "&"],
      beatSize: 2,
    });
    expect(deriveCountLabels(12, false)).toEqual({
      labels: ["1", "e", "&", "a", "2", "e", "&", "a", "3", "e", "&", "a"],
      beatSize: 4,
    });
    expect(deriveCountLabels(5, false)).toEqual({
      labels: ["1", "2", "3", "4", "5"],
      beatSize: 1,
    });
    expect(deriveCountLabels(0, false)).toEqual({
      labels: ["1", "&", "2", "&", "3", "&", "4", "&"],
      beatSize: 2,
    });
  });
});

describe("decodeStrumStroke", () => {
  it("maps verified UG stroke codes to down, up, and rest", () => {
    expect(decodeStrumStroke(STRUM_CODE.DOWN)).toBe("down");
    expect(decodeStrumStroke(STRUM_CODE.UP)).toBe("up");
    expect(decodeStrumStroke(STRUM_CODE.REST)).toBe("rest");
  });

  it("maps unknown wild codes and non-numeric values to unknown without throwing", () => {
    for (const code of [0, 2, 3, 201, 203, 1101, -1, Number.NaN, null, undefined, "1"]) {
      expect(decodeStrumStroke(code)).toBe("unknown");
    }
  });
});

describe("normalizeStrummingPatterns", () => {
  it("drops missing, non-array, empty-measure, and non-numeric payloads", () => {
    expect(normalizeStrummingPatterns(undefined)).toEqual([]);
    expect(normalizeStrummingPatterns(null)).toEqual([]);
    expect(normalizeStrummingPatterns("invalid")).toEqual([]);
    expect(normalizeStrummingPatterns([])).toEqual([]);
    expect(
      normalizeStrummingPatterns([
        null,
        {},
        { part: "Empty", denominator: 8, bpm: 80, is_triplet: false, measures: [] },
        { part: "BadMeasures", denominator: 8, bpm: 80, is_triplet: false, measures: [Number.NaN] },
      ]),
    ).toEqual([]);
  });

  it("handles missing optional fields and zero/invalid bpm defensively", () => {
    const pattern = normalizeStrummingPattern({
      bpm: 0,
      measures: [1, 202, 101, 202],
    });
    expect(pattern).not.toBeNull();
    expect(pattern!.part).toBe("");
    expect(pattern!.bpm).toBeUndefined();
    expect(pattern!.denominator).toBe(4);
    expect(pattern!.isTriplet).toBe(false);
    expect(pattern!.bars).toHaveLength(1);
    expect(pattern!.bars[0].beats.flatMap((b) => b.slots).map((s) => s.label)).toEqual([
      "1",
      "2",
      "3",
      "4",
    ]);

    const clamped = normalizeStrummingPattern({
      part: "  Fast  ",
      denominator: 8,
      bpm: 500,
      measures: [1, 101],
    });
    expect(clamped!.part).toBe("Fast");
    expect(clamped!.bpm).toBe(300);
  });

  it("splits multi-bar measures into separate bars with sequential flat slot indices", () => {
    const multiBar = normalizeStrummingPattern({
      part: "Verse",
      denominator: 4,
      bpm: 92,
      is_triplet: false,
      measures: [1, 202, 101, 202, 1, 101],
    });
    expect(multiBar).not.toBeNull();
    expect(multiBar!.bars).toHaveLength(2);
    expect(multiBar!.bars[0].slotCount).toBe(4);
    expect(multiBar!.bars[1].slotCount).toBe(2);
    expect(multiBar!.bars[1].beats.flatMap((b) => b.slots).map((s) => s.label)).toEqual([
      "1",
      "2",
    ]);
    expect(
      multiBar!.bars.flatMap((bar) => bar.beats.flatMap((beat) => beat.slots.map((slot) => slot.index))),
    ).toEqual([0, 1, 2, 3, 4, 5]);
  });
});

describe("describeStrummingPattern and play labels", () => {
  it("produces readable screen-reader descriptions for single-bar, multi-bar, and unknown strokes", () => {
    const single = normalizeStrummingPattern(chorusEighths)!;
    expect(describeStrummingPattern(single)).toBe(
      "Chorus strumming, 70 bpm: down, rest, down, up, rest, up, down, up",
    );

    const unknownAndNoBpm = normalizeStrummingPattern({
      part: "Bridge",
      denominator: 4,
      bpm: 0,
      is_triplet: false,
      measures: [1, 201, 101, 1101],
    })!;
    expect(describeStrummingPattern(unknownAndNoBpm)).toBe(
      "Bridge strumming: down, other, up, other",
    );

    const multiBar = normalizeStrummingPattern({
      part: "",
      denominator: 4,
      bpm: 84,
      is_triplet: false,
      measures: [1, 202, 1, 101, 202, 101, 1, 101],
    })!;
    expect(describeStrummingPattern(multiBar)).toBe(
      "Strumming pattern, 84 bpm: bar 1: down, rest, down, up; bar 2: rest, up, down, up",
    );
  });

  it("formats play and stop button aria-labels for named and unnamed patterns", () => {
    const named = normalizeStrummingPattern(chorusEighths)!;
    expect(strummingPlayButtonLabel(named, false)).toBe("Play Chorus strumming pattern, 70 bpm");
    expect(strummingPlayButtonLabel(named, true)).toBe("Stop Chorus strumming pattern, 70 bpm");

    const unnamed = normalizeStrummingPattern({
      part: "",
      denominator: 8,
      bpm: 84,
      is_triplet: false,
      measures: [1, 101, 1, 101, 1, 101, 1, 101],
    })!;
    expect(strummingPlayButtonLabel(unnamed, false)).toBe("Play strumming pattern, 84 bpm");
    expect(strummingPlayButtonLabel(unnamed, true)).toBe("Stop strumming pattern, 84 bpm");
  });
});

describe("StrummingPatterns markup, non-clickable cards, and play controls", () => {
  it("renders nothing when strummings are missing, empty, or all invalid", () => {
    for (const input of [
      undefined,
      [],
      [{ part: "Empty", denominator: 8, bpm: 70, is_triplet: false, measures: [] }],
      [null, { part: "Missing measures", bpm: 90 }],
    ]) {
      const markup = renderToStaticMarkup(
        createElement(StrummingPatterns, { strummings: input }),
      );
      expect(markup).toBe("");
    }
  });

  it("renders a non-clickable figure card with role=img bars and an independent play button", () => {
    const markup = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [chorusEighths],
      }),
    );

    expect(markup).toContain(
      '<section class="song-strumming-section" dir="ltr" aria-label="Strumming pattern">',
    );
    expect(markup).toContain("<span>STRUMMING PATTERN</span>");
    expect(markup).toContain('<figure class="strumming-pattern-card">');
    expect(markup).not.toContain('<button type="button" class="strumming-pattern-card');
    expect(markup).not.toContain("Set metronome");
    expect(markup).toContain(
      '<button type="button" class="strumming-play-button" aria-pressed="false" aria-label="Play Chorus strumming pattern, 70 bpm" title="Play at 70 BPM">',
    );
    expect(markup).toContain('class="strumming-play-icon"');
    expect(markup).toContain('<span class="strumming-part">Chorus</span>');
    expect(markup).toContain('<span class="strumming-bpm">70 bpm</span>');
    expect(markup).toContain(
      '<div class="strumming-bars" role="img" aria-label="Chorus strumming, 70 bpm: down, rest, down, up, rest, up, down, up">',
    );
    expect(markup).toContain('class="strumming-arrow-svg" viewBox="0 0 12 18" aria-hidden="true"');
    expect(markup).toContain('class="strumming-rest-mark"');
    expect(markup).toContain('<span class="strumming-count is-downbeat">1</span>');
    expect(markup).toContain('<span class="strumming-count">&amp;</span>');
    expect(markup).toContain('<span class="strumming-beat-bracket"></span>');
  });

  it("omits the play button for patterns with zero or invalid bpm while keeping display semantics", () => {
    const markup = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [
          {
            part: "Verse",
            denominator: 16,
            bpm: 0,
            is_triplet: false,
            measures: [1, 202, 2, 101, 201, 202, 3, 101, 1, 202, 203, 101, 1101, 202, 1, 101],
          },
          {
            part: "Outro",
            denominator: 4,
            bpm: 88,
            is_triplet: false,
            measures: [1, 202, 1, 101, 1, 101, 202, 1],
          },
        ],
      }),
    );

    expect(markup).toContain('aria-label="Strumming patterns"');
    expect(markup).toContain('class="strumming-bar is-dense has-brackets"');
    expect(markup).toContain('class="strumming-unknown-mark"');
    expect(markup).not.toContain("0 bpm");
    expect(markup).toContain('role="img" aria-label="Verse strumming:');
    expect(markup.match(/<button\b/g)?.length).toBe(1);
    expect(markup).toContain('aria-label="Play Outro strumming pattern, 88 bpm"');
    expect(markup.match(/class="strumming-bar"/g)?.length).toBe(2);
  });

  it("marks only the active pattern as playing with stop control and highlights only its current slot", () => {
    const markup = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [
          chorusEighths,
          {
            part: "Outro",
            denominator: 4,
            bpm: 88,
            is_triplet: false,
            measures: [1, 202, 1, 101, 1, 101, 202, 1],
          },
        ],
        playbackState: { playingIndex: 0, activeSlotIndex: 2 },
      }),
    );

    expect(markup.match(/class="strumming-pattern-card is-playing"/g)?.length).toBe(1);
    expect(markup).toContain(
      '<button type="button" class="strumming-play-button is-playing" aria-pressed="true" aria-label="Stop Chorus strumming pattern, 70 bpm" title="Stop strumming pattern">',
    );
    expect(markup).toContain('class="strumming-stop-icon"');
    expect(markup).toContain(
      '<button type="button" class="strumming-play-button" aria-pressed="false" aria-label="Play Outro strumming pattern, 88 bpm" title="Play at 88 BPM">',
    );
    expect(markup.match(/strumming-slot--[a-z]+ is-current/g)).toEqual([
      "strumming-slot--down is-current",
    ]);

    const multiBarPlaying = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [
          {
            part: "Outro",
            denominator: 4,
            bpm: 88,
            is_triplet: false,
            measures: [1, 202, 1, 101, 1, 101, 202, 1],
          },
        ],
        playbackState: { playingIndex: 0, activeSlotIndex: 5 },
      }),
    );
    expect(multiBarPlaying.match(/strumming-slot--[a-z]+ is-current/g)).toEqual([
      "strumming-slot--up is-current",
    ]);
  });
});
