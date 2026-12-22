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
import { strummingSlotDurationSeconds, strummingSlotsPerBeat } from "./strummingPlayback";
import type { StrummingPattern } from "../types";

const chorusEighths: StrummingPattern = {
  part: "Chorus",
  denominator: 8,
  bpm: 70,
  is_triplet: false,
  measures: [1, 202, 1, 101, 202, 101, 1, 101],
};

const seasideBasicPattern: StrummingPattern = {
  part: "Basic Pattern",
  denominator: 16,
  bpm: 65,
  is_triplet: true,
  measures: [
    1, 202, 202, 202, 202, 101,
    1, 202, 101, 202, 1, 101,
    1, 202, 202, 202, 202, 101,
    1, 202, 101, 202, 1, 101,
  ],
};

const seasideVariationPattern: StrummingPattern = {
  part: "Variation",
  denominator: 16,
  bpm: 65,
  is_triplet: true,
  measures: [
    1, 202, 202, 202, 202, 101,
    1, 202, 101, 202, 1, 101,
    1001, 202, 202, 202, 202, 101,
    1, 202, 101, 202, 1, 101,
  ],
};

describe("deriveCountLabels", () => {
  it("derives standard 4/4 quarter, eighth, and sixteenth count labels, beat groups, and beams", () => {
    expect(deriveCountLabels(4, false)).toEqual({
      labels: ["1", "2", "3", "4"],
      beatSize: 1,
      bracketSize: 1,
      isTripletBracket: false,
      beamStyle: "none",
    });
    expect(deriveCountLabels(8, false)).toEqual({
      labels: ["1", "&", "2", "&", "3", "&", "4", "&"],
      beatSize: 2,
      bracketSize: 2,
      isTripletBracket: false,
      beamStyle: "single",
    });
    expect(deriveCountLabels(16, false)).toEqual({
      labels: ["1", "e", "&", "a", "2", "e", "&", "a", "3", "e", "&", "a", "4", "e", "&", "a"],
      beatSize: 4,
      bracketSize: 2,
      isTripletBracket: false,
      beamStyle: "double",
    });
  });

  it("derives UG triplet count labels by scaling base denominators by 3/2", () => {
    expect(deriveCountLabels(8, true)).toEqual({
      labels: ["1", "&", "a", "2", "&", "a", "3", "&", "a", "4", "&", "a"],
      beatSize: 3,
      bracketSize: 3,
      isTripletBracket: true,
      beamStyle: "triplet",
    });
    expect(deriveCountLabels(16, true)).toEqual({
      labels: [
        "1", "", "", "&", "", "",
        "2", "", "", "&", "", "",
        "3", "", "", "&", "", "",
        "4", "", "", "&", "", "",
      ],
      beatSize: 6,
      bracketSize: 3,
      isTripletBracket: true,
      beamStyle: "triplet",
    });
    expect(deriveCountLabels(4, true)).toEqual({
      labels: ["1", "", "", "3", "", ""],
      beatSize: 1.5,
      bracketSize: 3,
      isTripletBracket: true,
      beamStyle: "triplet",
    });
    expect(deriveCountLabels(6, true)).toEqual({
      labels: ["1", "&", "a", "2", "&", "a", "3", "&", "a"],
      beatSize: 3,
      bracketSize: 3,
      isTripletBracket: true,
      beamStyle: "triplet",
    });
    expect(deriveCountLabels(12, true)).toEqual({
      labels: [
        "1", "", "", "&", "", "",
        "2", "", "", "&", "", "",
        "3", "", "", "&", "", "",
      ],
      beatSize: 6,
      bracketSize: 3,
      isTripletBracket: true,
      beamStyle: "triplet",
    });
    expect(deriveCountLabels(9, true)).toEqual({
      labels: ["1", "&", "a", "2", "&", "a", "3", "&", "a"],
      beatSize: 3,
      bracketSize: 3,
      isTripletBracket: true,
      beamStyle: "triplet",
    });
  });

  it("derives non-triplet 3/4 feel labels for 6 and 12 slots and falls back safely for unusual denominators", () => {
    expect(deriveCountLabels(6, false)).toEqual({
      labels: ["1", "&", "2", "&", "3", "&"],
      beatSize: 2,
      bracketSize: 2,
      isTripletBracket: false,
      beamStyle: "single",
    });
    expect(deriveCountLabels(12, false)).toEqual({
      labels: ["1", "e", "&", "a", "2", "e", "&", "a", "3", "e", "&", "a"],
      beatSize: 4,
      bracketSize: 2,
      isTripletBracket: false,
      beamStyle: "double",
    });
    expect(deriveCountLabels(5, false)).toEqual({
      labels: ["1", "2", "3", "4", "5"],
      beatSize: 1,
      bracketSize: 1,
      isTripletBracket: false,
      beamStyle: "none",
    });
    expect(deriveCountLabels(5, true)).toEqual({
      labels: ["1", "2", "3", "4", "5"],
      beatSize: 1,
      bracketSize: 1,
      isTripletBracket: false,
      beamStyle: "none",
    });
    expect(deriveCountLabels(0, false)).toEqual({
      labels: ["1", "&", "2", "&", "3", "&", "4", "&"],
      beatSize: 2,
      bracketSize: 2,
      isTripletBracket: false,
      beamStyle: "single",
    });
  });
});

describe("decodeStrumStroke", () => {
  it("maps observed and inferred UG stroke codes explicitly", () => {
    expect(decodeStrumStroke(STRUM_CODE.DOWN)).toBe("down");
    expect(decodeStrumStroke(STRUM_CODE.UP)).toBe("up");
    expect(decodeStrumStroke(101)).toBe("up");
    expect(decodeStrumStroke(STRUM_CODE.ACCENTED_UP)).toBe("accented-up");
    expect(decodeStrumStroke(103)).toBe("accented-up");
    expect(decodeStrumStroke(STRUM_CODE.ACCENTED_UP_LEGACY)).toBe("accented-up");
    expect(decodeStrumStroke(1101)).toBe("accented-up");
    expect(decodeStrumStroke(STRUM_CODE.MUTED_DOWN)).toBe("muted-down");
    expect(decodeStrumStroke(2)).toBe("muted-down");
    expect(decodeStrumStroke(STRUM_CODE.ACCENTED_DOWN)).toBe("accented-down");
    expect(decodeStrumStroke(3)).toBe("accented-down");
    expect(decodeStrumStroke(STRUM_CODE.REST)).toBe("rest");
    expect(decodeStrumStroke(STRUM_CODE.REST_DOWN)).toBe("rest");
    expect(decodeStrumStroke(STRUM_CODE.REST_MUTED)).toBe("rest");
  });

  it("maps unrecognized codes (including 102 and 1001) and non-numeric values to unknown without throwing", () => {
    for (const code of [0, 4, 102, 999, 1001, -1, Number.NaN, null, undefined, "1"]) {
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

  it("inherits song BPM when the pattern has no override", () => {
    const inherited = normalizeStrummingPattern({ part: "Verse", denominator: 8, measures: [1, 202, 101, 202, 1, 202, 101, 202] }, 90);
    expect(inherited!.bpm).toBe(90);
    const overridden = normalizeStrummingPattern({ part: "Chorus", denominator: 8, bpm: 140, measures: [1, 202, 101, 202, 1, 202, 101, 202] }, 90);
    expect(overridden!.bpm).toBe(140);
    const noSongBpm = normalizeStrummingPattern({ denominator: 8, measures: [1, 202, 101, 202, 1, 202, 101, 202] });
    expect(noSongBpm!.bpm).toBeUndefined();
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

  it("interprets Seaside (denominator 16, triplet, 65 bpm, 24 measures) as one 24-slot bar with 6 slots/beat", () => {
    const normalized = normalizeStrummingPattern(seasideBasicPattern);
    expect(normalized).not.toBeNull();
    expect(normalized!.denominator).toBe(16);
    expect(normalized!.slotsPerBar).toBe(24);
    expect(normalized!.isTriplet).toBe(true);
    expect(normalized!.bpm).toBe(65);
    expect(normalized!.bars).toHaveLength(1);

    const bar = normalized!.bars[0];
    expect(bar.slotCount).toBe(24);
    expect(bar.beatSize).toBe(6);
    expect(bar.bracketSize).toBe(3);
    expect(bar.isTripletBracket).toBe(true);
    expect(bar.beamStyle).toBe("triplet");
    expect(bar.beats).toHaveLength(8);
    expect(bar.beats.every((group) => group.slots.length === 3)).toBe(true);

    const flatSlots = bar.beats.flatMap((group) => group.slots);
    expect(flatSlots).toHaveLength(24);
    expect(flatSlots.map((slot) => slot.label)).toEqual([
      "1", "", "", "&", "", "",
      "2", "", "", "&", "", "",
      "3", "", "", "&", "", "",
      "4", "", "", "&", "", "",
    ]);
    expect(flatSlots.filter((slot) => slot.isDownbeat).map((slot) => slot.index)).toEqual([
      0, 6, 12, 18,
    ]);

    expect(strummingSlotsPerBeat(normalized!.denominator, normalized!.isTriplet)).toBe(6);
    const slotSeconds = strummingSlotDurationSeconds(
      normalized!.bpm,
      normalized!.denominator,
      normalized!.isTriplet,
    )!;
    expect(slotSeconds).toBeCloseTo(60 / 65 / 6, 6);
    expect(slotSeconds).toBeCloseTo(0.1538, 4);
    expect(slotSeconds * bar.slotCount).toBeCloseTo(3.6923, 4);

    // 48 measures with denominator 16 triplet splits into two full 24-slot bars.
    const twoBars = normalizeStrummingPattern({
      ...seasideBasicPattern,
      measures: [...seasideBasicPattern.measures, ...seasideBasicPattern.measures],
    })!;
    expect(twoBars.bars).toHaveLength(2);
    expect(twoBars.bars[0].slotCount).toBe(24);
    expect(twoBars.bars[1].slotCount).toBe(24);
  });

  it("interprets denominator 8 triplet as 12 effective slots/bar and keeps 9-slot and 24-slot payloads intact", () => {
    const twelve = normalizeStrummingPattern({
      part: "Verse",
      denominator: 8,
      bpm: 120,
      is_triplet: true,
      measures: [1, 202, 101, 1, 202, 101, 1, 202, 101, 1, 202, 101],
    })!;
    expect(twelve.denominator).toBe(8);
    expect(twelve.slotsPerBar).toBe(12);
    expect(twelve.bars).toHaveLength(1);
    expect(twelve.bars[0].slotCount).toBe(12);
    expect(twelve.bars[0].beatSize).toBe(3);
    expect(twelve.bars[0].bracketSize).toBe(3);
    expect(twelve.bars[0].isTripletBracket).toBe(true);
    expect(twelve.bars[0].beats.flatMap((b) => b.slots).map((s) => s.label)).toEqual([
      "1", "&", "a", "2", "&", "a", "3", "&", "a", "4", "&", "a",
    ]);

    // 3/4 wild example: denominator 8, is_triplet true, 9 measures -> 1 bar of 9 slots.
    const nine = normalizeStrummingPattern({
      part: "Waltz",
      denominator: 8,
      bpm: 90,
      is_triplet: true,
      measures: [1, 202, 101, 1, 202, 101, 1, 202, 101],
    })!;
    expect(nine.bars).toHaveLength(1);
    expect(nine.bars[0].slotCount).toBe(9);
    expect(nine.bars[0].beats.flatMap((b) => b.slots).map((s) => s.label)).toEqual([
      "1", "&", "a", "2", "&", "a", "3", "&", "a",
    ]);

    // 24 measures of denominator 8 triplet splits into two 12-slot bars.
    const twoTripletEighthBars = normalizeStrummingPattern({
      part: "Chorus",
      denominator: 8,
      bpm: 100,
      is_triplet: true,
      measures: Array.from({ length: 24 }, (_, idx) => (idx % 3 === 0 ? 1 : 202)),
    })!;
    expect(twoTripletEighthBars.bars).toHaveLength(2);
    expect(twoTripletEighthBars.bars[0].slotCount).toBe(12);
    expect(twoTripletEighthBars.bars[1].slotCount).toBe(12);
  });

  it("keeps 4 four-slot beats with bracketSize 2 and beat-only downbeats for straight denominator 16", () => {
    const normalized = normalizeStrummingPattern({
      part: "Main Pattern",
      denominator: 16,
      bpm: 111,
      is_triplet: false,
      measures: [
        1, 202, 202, 202,
        3, 202, 202, 101,
        1, 202, 101, 202,
        3, 202, 101, 202,
      ],
    })!;
    expect(normalized.bars).toHaveLength(1);
    const bar = normalized.bars[0];
    expect(bar.beatSize).toBe(4);
    expect(bar.bracketSize).toBe(2);
    expect(bar.beamStyle).toBe("double");
    expect(bar.isTripletBracket).toBe(false);
    expect(bar.beats).toHaveLength(4);
    expect(bar.beats.every((beat) => beat.slots.length === 4)).toBe(true);

    const flatSlots = bar.beats.flatMap((beat) => beat.slots);
    expect(flatSlots.filter((slot) => slot.isDownbeat).map((slot) => slot.index)).toEqual([
      0, 4, 8, 12,
    ]);
    expect(flatSlots[4].stroke).toBe("accented-down");
    expect(flatSlots[12].stroke).toBe("accented-down");
  });
});

describe("describeStrummingPattern and play labels", () => {
  it("produces readable screen-reader descriptions for all stroke types and multi-bar patterns", () => {
    const single = normalizeStrummingPattern(chorusEighths)!;
    expect(describeStrummingPattern(single)).toBe(
      "Chorus strumming, 70 bpm: down, rest, down, up, rest, up, down, up",
    );

    const allStrokeKinds = normalizeStrummingPattern({
      part: "Bridge",
      denominator: 8,
      bpm: 0,
      is_triplet: false,
      measures: [1, 3, 2, 101, 1101, 201, 202, 203, 999],
    })!;
    expect(describeStrummingPattern(allStrokeKinds)).toBe(
      "Bridge strumming: bar 1: down, accented down, muted down, up, accented up, rest, rest, rest; bar 2: pause",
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
    expect(
      markup.match(/<span class="strumming-beat-bracket strumming-beat-bracket--single"><\/span>/g)?.length,
    ).toBe(4);
  });

  it("renders accented downstrokes (code 3) as > above down arrow with 8 double-beam brackets per den16 bar", () => {
    const markup = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [
          {
            part: "Main Pattern",
            denominator: 16,
            bpm: 111,
            is_triplet: false,
            measures: [
              1, 202, 202, 202,
              3, 202, 202, 101,
              1, 202, 101, 202,
              3, 202, 101, 202,
            ],
          },
        ],
        playbackState: { playingIndex: 0, activeSlotIndex: 4 },
      }),
    );

    expect(markup).toContain(
      'aria-label="Main Pattern strumming, 111 bpm: down, rest, rest, rest, accented down, rest, rest, up, down, rest, up, rest, accented down, rest, up, rest"',
    );
    expect(markup.match(/class="strumming-slot strumming-slot--accented-down\b/g)?.length).toBe(2);
    expect(markup.match(/strumming-slot--[a-z-]+ is-current/g)).toEqual([
      "strumming-slot--accented-down is-current",
    ]);
    expect(markup.match(/class="strumming-arrow-svg strumming-accented-down-svg"/g)?.length).toBe(2);
    expect(markup.match(/class="strumming-accent-mark"/g)?.length).toBe(2);
    expect(markup.match(/class="strumming-beat-brackets"/g)?.length).toBe(4);
    expect(
      markup.match(/<span class="strumming-beat-bracket strumming-beat-bracket--double"><\/span>/g)?.length,
    ).toBe(8);
    expect(markup.match(/class="strumming-count is-downbeat"/g)?.length).toBe(4);
  });

  it("renders muted downstrokes (code 2) as x above down arrow on beats 2 and 4 with 4 single-beam brackets for den8", () => {
    const finneasEighths: StrummingPattern = {
      part: "Verse",
      denominator: 8,
      bpm: 128,
      is_triplet: false,
      measures: [1, 202, 2, 101, 202, 101, 2, 101],
    };
    const normalized = normalizeStrummingPattern(finneasEighths)!;
    const slots = normalized.bars[0].beats.flatMap((beat) => beat.slots);
    expect(slots.filter((slot) => slot.stroke === "muted-down").map((slot) => slot.label)).toEqual([
      "2",
      "4",
    ]);

    const markup = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [finneasEighths],
      }),
    );

    expect(markup).toContain(
      'aria-label="Verse strumming, 128 bpm: down, rest, muted down, up, rest, up, muted down, up"',
    );
    expect(markup.match(/class="strumming-slot strumming-slot--muted-down"/g)?.length).toBe(2);
    expect(markup.match(/class="strumming-arrow-svg strumming-muted-down-svg"/g)?.length).toBe(2);
    expect(markup.match(/class="strumming-mute-x"/g)?.length).toBe(2);
    expect(markup).not.toContain("strumming-pause-mark");
    expect(markup).not.toContain("strumming-muted-mark");
    expect(
      markup.match(/<span class="strumming-beat-bracket strumming-beat-bracket--single"><\/span>/g)?.length,
    ).toBe(4);
  });

  it("renders UG code 103 as an accented upstroke (> over up) and 101 as plain up (Hallelujah pattern)", () => {
    const hallelujahPattern: StrummingPattern = {
      part: "Main Pattern",
      denominator: 6,
      bpm: 64,
      is_triplet: false,
      measures: [3, 202, 1, 103, 1, 101],
    };
    const normalized = normalizeStrummingPattern(hallelujahPattern)!;
    const strokes = normalized.bars[0].beats.flatMap((beat) => beat.slots.map((slot) => slot.stroke));
    expect(strokes).toEqual(["accented-down", "rest", "down", "accented-up", "down", "up"]);

    const markup = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [hallelujahPattern],
      }),
    );

    expect(markup).toContain(
      'aria-label="Main Pattern strumming, 64 bpm: accented down, rest, down, accented up, down, up"',
    );
    expect(markup.match(/class="strumming-slot strumming-slot--accented-up"/g)?.length).toBe(1);
    expect(markup.match(/class="strumming-arrow-svg strumming-accented-up-svg"/g)?.length).toBe(1);
    expect(markup.match(/class="strumming-slot strumming-slot--up"/g)?.length).toBe(1);
    expect(markup.match(/class="strumming-accent-mark"/g)?.length).toBe(2);
    expect(markup).not.toContain("strumming-pause-mark");
    expect(markup).not.toContain("strumming-slot--unknown");
  });

  it("renders 8 sub-beat double beams for den16, distinct muted-down/accented/unknown-pause glyphs, and omits play for 0 bpm", () => {
    const markup = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [
          {
            part: "Verse",
            denominator: 16,
            bpm: 0,
            is_triplet: false,
            measures: [1, 202, 2, 101, 201, 202, 3, 101, 1, 202, 203, 101, 1101, 202, 999, 101],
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
    expect(markup.match(/class="strumming-beat-brackets"/g)?.length).toBe(4);
    expect(
      markup.match(/<span class="strumming-beat-bracket strumming-beat-bracket--double"><\/span>/g)?.length,
    ).toBe(8);
    expect(markup).toContain('<svg class="strumming-pause-mark" viewBox="0 0 12 18"');
    expect(markup).toContain('class="strumming-slot strumming-slot--muted-down"');
    expect(markup).toContain('class="strumming-arrow-svg strumming-muted-down-svg"');
    expect(markup).toContain('class="strumming-slot strumming-slot--accented-down"');
    expect(markup).toContain('class="strumming-arrow-svg strumming-accented-down-svg"');
    expect(markup).toContain('class="strumming-slot strumming-slot--accented-up"');
    expect(markup).toContain('class="strumming-arrow-svg strumming-accented-up-svg"');
    expect(markup).toContain('class="strumming-slot strumming-slot--unknown"');
    expect(markup).not.toContain("strumming-muted-mark");
    expect(markup).not.toContain("0 bpm");
    expect(markup).toContain(
      'role="img" aria-label="Verse strumming: down, rest, muted down, up, rest, rest, accented down, up, down, rest, rest, up, accented up, rest, pause, up"',
    );
    expect(markup.match(/<button\b/g)?.length).toBe(2);
    expect(markup).toContain('aria-label="Show strumming patterns"');
    expect(markup).toContain('aria-label="Play Outro strumming pattern, 88 bpm"');
    expect(markup.match(/class="strumming-bar"/g)?.length).toBe(2);
  });

  it("renders expected bracket counts for triplet-8 (4), 3/4 den12 (6), and truncated den16 beats (7)", () => {
    const tripletEighthMarkup = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [
          {
            part: "Triplet",
            denominator: 8,
            bpm: 100,
            is_triplet: true,
            measures: [1, 202, 101, 1, 202, 101, 1, 202, 101, 1, 202, 101],
          },
        ],
      }),
    );
    expect(
      tripletEighthMarkup.match(/<span class="strumming-beat-bracket strumming-beat-bracket--triplet"><span class="strumming-triplet-num">3<\/span><\/span>/g)?.length,
    ).toBe(4);

    const waltzSixteenthsMarkup = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [
          {
            part: "Waltz 16",
            denominator: 12,
            bpm: 90,
            is_triplet: false,
            measures: [1, 202, 101, 202, 1, 202, 101, 202, 1, 202, 101, 202],
          },
        ],
      }),
    );
    expect(
      waltzSixteenthsMarkup.match(/<span class="strumming-beat-bracket strumming-beat-bracket--double"><\/span>/g)?.length,
    ).toBe(6);

    const truncatedSixteenthsMarkup = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [
          {
            part: "Short",
            denominator: 16,
            bpm: 100,
            is_triplet: false,
            measures: [1, 202, 101, 202, 1, 202, 101, 202, 1, 202, 101, 202, 1, 202, 101],
          },
        ],
      }),
    );
    expect(
      truncatedSixteenthsMarkup.match(/<span class="strumming-beat-bracket strumming-beat-bracket--double"><\/span>/g)?.length,
    ).toBe(7);
  });

  it("renders Seaside triplet 16 patterns in one bar with eighth-triplet 3 brackets and pause glyph for unknown codes", () => {
    const markup = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [seasideBasicPattern, seasideVariationPattern],
        playbackState: { playingIndex: 1, activeSlotIndex: 12 },
      }),
    );

    expect(markup.match(/class="strumming-bar is-dense is-quad has-brackets"/g)?.length).toBe(2);
    // 8 triplet brackets per 24-slot bar across 2 patterns = 16 brackets with "3" markers.
    expect(
      markup.match(/<span class="strumming-beat-bracket strumming-beat-bracket--triplet"><span class="strumming-triplet-num">3<\/span><\/span>/g)?.length,
    ).toBe(16);
    expect(markup).toContain('<svg class="strumming-pause-mark" viewBox="0 0 12 18"');
    expect(markup).toContain("Variation strumming, 65 bpm:");
    expect(markup).toContain(", pause, ");
    expect(markup.match(/strumming-slot--[a-z-]+ is-current/g)).toEqual([
      "strumming-slot--unknown is-current",
    ]);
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
    expect(markup.match(/strumming-slot--[a-z-]+ is-current/g)).toEqual([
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
    expect(multiBarPlaying.match(/strumming-slot--[a-z-]+ is-current/g)).toEqual([
      "strumming-slot--up is-current",
    ]);
  });
});
