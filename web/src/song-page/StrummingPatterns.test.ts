import { describe, expect, it } from "vitest";
import { createElement, isValidElement, type ReactElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { Metronome } from "../Metronome";
import { SongHeader } from "./SongHeader";
import {
  applyStrummingPatternBpm,
  decodeStrumStroke,
  deriveCountLabels,
  describeStrummingPattern,
  normalizeStrummingPattern,
  normalizeStrummingPatterns,
  STRUM_CODE,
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

function collectElements(node: ReactNode, found: ReactElement[] = []): ReactElement[] {
  if (Array.isArray(node)) {
    for (const child of node) collectElements(child, found);
  } else if (isValidElement(node)) {
    found.push(node);
    const props = node.props as { children?: ReactNode };
    if (props.children !== undefined) collectElements(props.children, found);
  }
  return found;
}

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

  it("splits multi-bar measures into separate bars including partial trailing bars", () => {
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
  });
});

describe("describeStrummingPattern", () => {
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
});

describe("StrummingPatterns markup and accessibility", () => {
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

  it("renders LTR section, arrows with aria-hidden, counts, beat brackets, and descriptive aria-label", () => {
    const markup = renderToStaticMarkup(
      createElement(StrummingPatterns, {
        strummings: [chorusEighths],
        activeBpm: 70,
        metronomeOpen: true,
        onSelectBpm: () => undefined,
      }),
    );

    expect(markup).toContain('<section class="song-strumming-section" dir="ltr" aria-label="Strumming pattern">');
    expect(markup).toContain("<span>STRUMMING PATTERN</span>");
    expect(markup).toContain(
      'aria-label="Chorus strumming, 70 bpm: down, rest, down, up, rest, up, down, up. Set metronome to 70 bpm"',
    );
    expect(markup).toContain('class="strumming-pattern-card is-interactive is-active"');
    expect(markup).toContain('<span class="strumming-part">Chorus</span>');
    expect(markup).toContain('<span class="strumming-bpm">70 bpm</span>');
    expect(markup).toContain('class="strumming-arrow-svg" viewBox="0 0 12 18" aria-hidden="true"');
    expect(markup).toContain('class="strumming-rest-mark"');
    expect(markup).toContain('<span class="strumming-count is-downbeat">1</span>');
    expect(markup).toContain('<span class="strumming-count">&amp;</span>');
    expect(markup).toContain('<span class="strumming-beat-bracket"></span>');
  });

  it("renders unknown codes as muted marks, dense 16-slot bars, and multi-bar rows without crashing", () => {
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
        onSelectBpm: () => undefined,
      }),
    );

    expect(markup).toContain('aria-label="Strumming patterns"');
    expect(markup).toContain('class="strumming-bar is-dense has-brackets"');
    expect(markup).toContain('class="strumming-unknown-mark"');
    expect(markup).not.toContain("0 bpm");
    expect(markup).toContain('role="img" aria-label="Verse strumming:');
    expect(markup.match(/class="strumming-bar"/g)?.length).toBe(2);
  });
});

describe("StrummingPatterns BPM click wiring", () => {
  it("invokes onSelectBpm when clicking an interactive pattern and omits button when bpm is zero", () => {
    const selected: number[] = [];
    const tree = StrummingPatterns({
      strummings: [
        chorusEighths,
        {
          part: "Free time",
          denominator: 4,
          bpm: 0,
          is_triplet: false,
          measures: [1, 202, 1, 101],
        },
        {
          part: "Bridge",
          denominator: 8,
          bpm: 112,
          is_triplet: false,
          measures: [1, 101, 1, 101, 1, 101, 1, 101],
        },
      ],
      onSelectBpm: (value) => selected.push(value),
    });

    const buttons = collectElements(tree).filter((el) => el.type === "button");
    expect(buttons).toHaveLength(2);

    (buttons[0].props as { onClick?: () => void }).onClick?.();
    (buttons[1].props as { onClick?: () => void }).onClick?.();
    expect(selected).toEqual([70, 112]);
  });

  it("updates shared bpm and opens metronome so SongHeader and Metronome stay in sync", () => {
    let bpm = 100;
    let showMetronome = false;
    const actions = {
      setBpm: (value: number) => {
        bpm = value;
      },
      setShowMetronome: (open: boolean) => {
        showMetronome = open;
      },
    };

    expect(applyStrummingPatternBpm(0, actions)).toBe(false);
    expect(bpm).toBe(100);
    expect(showMetronome).toBe(false);

    expect(applyStrummingPatternBpm(70, actions)).toBe(true);
    expect(bpm).toBe(70);
    expect(showMetronome).toBe(true);

    const headerMarkup = renderToStaticMarkup(
      createElement(SongHeader, {
        actions: null,
        activeSong: { id: "s1", title: "Test Song", artist: "Test Artist", bpm: 92 },
        onBack: () => undefined,
        onArtist: () => undefined,
        bpm,
        showMetronome,
        setShowMetronome: () => undefined,
        metronomePresentation: "rail",
        showKeyNotes: false,
        showTuningNotes: false,
        setShowKeyNotes: () => undefined,
        setShowTuningNotes: () => undefined,
        liked: false,
        onToggleLike: () => undefined,
        steps: 0,
        onTranspose: () => undefined,
        lyricsSize: 16,
        onLyricsSize: () => undefined,
        lyricsRange: { min: 12, max: 24 },
        mobileToolsOpen: false,
        setMobileToolsOpen: () => undefined,
      }),
    );
    expect(headerMarkup).toContain('aria-expanded="true" aria-controls="song-metronome">70 BPM</button>');

    const metronomeMarkup = renderToStaticMarkup(
      createElement(Metronome, {
        songId: "s1",
        songBpm: 92,
        bpm,
        setBpm: () => undefined,
        open: showMetronome,
        onClose: () => undefined,
        presentation: "rail",
      }),
    );
    expect(metronomeMarkup).toContain("<h2>70 BPM</h2>");
    expect(metronomeMarkup).toContain('value="70"');
    expect(metronomeMarkup).toContain(">Original 92 BPM</button>");
  });
});
