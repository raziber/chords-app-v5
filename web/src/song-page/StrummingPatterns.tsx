/**
 * Song-page strumming pattern display, UG payload normalization, and audio preview controls.
 *
 * Responsibilities and invariants:
 * - Renders only when at least one valid strumming pattern with numeric measure slots exists.
 * - Always renders left-to-right (`dir="ltr"`) regardless of song lyric direction.
 * - Ultimate Guitar measure codes:
 *     - Verified from UG payloads/screenshots: `1` (downstroke), `2` (muted downstroke: `x`
 *       above down arrow), `3` (accented downstroke: `>` above down arrow), `101` (plain
 *       upstroke), `103` (accented upstroke: `>` above up arrow), `202` (rest).
 *     - Legacy/inferred (not yet verified against UG docs or screenshots): `1101` (kept mapped
 *       to accented upstroke), `201`/`203` (rest variants).
 *     - Any unrecognized or invalid code (including `102` and `1001`) decodes to `unknown`,
 *       renders a pause mark (`II`), is spoken as `"pause"`, and schedules silence.
 * - In UG payloads, `denominator` is the base straight subdivision per bar and `is_triplet`
 *   scales slots per bar and per beat by `3/2` when `denominator * 3/2` is an integer:
 *     - Triplet `16` (24 slots/bar, 6/beat): `1 _ _ & _ _ 2 _ _ & _ _ 3 _ _ & _ _ 4 _ _ & _ _`
 *       with 3-slot eighth-triplet brackets marked `"3"`.
 *     - Triplet `8` (12 slots/bar, 3/beat): `1 & a 2 & a 3 & a 4 & a` with 3-slot `"3"` brackets.
 *     - Triplet `4` (6 slots/bar, 1.5/beat): `1 _ _ 3 _ _` with two 3-slot `"3"` brackets.
 *     - Straight `16` (or `12` in 3/4): `1 e & a ...` (`beatSize = 4`, `bracketSize = 2`,
 *       double beam per eighth-note pair: `1 e | & a`).
 *     - Straight `8` (or `6` in 3/4): `1 & ...` (`beatSize = 2`, `bracketSize = 2`, single beam).
 *     - Straight `4` (or <= 4 / odd fallback): `1 2 3 4 ...` (`beatSize = 1`, no beam).
 * - Pattern cards are non-interactive `<figure>` elements with an accessible `role="img"`
 *   description on the pattern diagram. Patterns with a valid positive BPM expose an
 *   independent play/stop button that loops synthesized guitar strumming audio and highlights
 *   the active slot without changing the song-page metronome BPM.
 */
import { useEffect, useRef, useState, type CSSProperties } from "react";
import { songBpm } from "../tempo";
import type { StrummingPattern } from "../types";
import {
  createStrummingPlaybackController,
  effectiveSlotsPerBar,
  strummingSlotsPerBeat,
  type StrummingPlaybackController,
  type StrummingPlaybackState,
} from "./strummingPlayback";
import "./strumming-patterns.css";

/**
 * Ultimate Guitar strumming stroke codes.
 *
 * Codes `1`, `2`, `3`, `101`, `103`, and `202` are observed in UG payloads/screenshots
 * (`103` renders as `>` above an up arrow). Codes `201`, `203`, and legacy `1101` are
 * unverified; `1101` remains mapped to accented upstroke for compatibility. Unrecognized
 * codes (including `102` and `1001`) fall back to `unknown`, which renders a pause mark
 * (`II`) and schedules silence.
 */
export const STRUM_CODE = {
  DOWN: 1,
  MUTED_DOWN: 2,
  ACCENTED_DOWN: 3,
  UP: 101,
  ACCENTED_UP: 103,
  REST_DOWN: 201,
  REST: 202,
  REST_MUTED: 203,
  ACCENTED_UP_LEGACY: 1101,
} as const;

export type StrumStroke =
  | "down"
  | "up"
  | "accented-down"
  | "accented-up"
  | "muted-down"
  | "pause"
  | "rest"
  | "unknown";

export type StrumBeamStyle = "none" | "single" | "double" | "triplet";

export type BarCountSpec = {
  /** Count label for each slot in one bar (empty string for unlabeled triplet subdivisions). */
  labels: string[];
  /** Number of slots per quarter-note beat (e.g. 1, 2, 3, 4, 6; 1.5 for quarter-note triplets). */
  beatSize: number;
  /** Number of slots grouped under each visual bracket (`1` means no bracket). */
  bracketSize: number;
  /** Whether each bracket represents a triplet (`"3"`) grouping. */
  isTripletBracket: boolean;
  /** Visual beam style rendered beneath each grouped beat. */
  beamStyle: StrumBeamStyle;
};

export type StrummingSlot = {
  /** Flat 0-based slot index across all bars of the pattern. */
  index: number;
  code: number | null;
  stroke: StrumStroke;
  label: string;
  isDownbeat: boolean;
};

export type StrummingBeat = {
  slots: StrummingSlot[];
};

export type StrummingBar = {
  beats: StrummingBeat[];
  beatSize: number;
  bracketSize: number;
  isTripletBracket: boolean;
  beamStyle: StrumBeamStyle;
  slotCount: number;
};

export type NormalizedStrummingPattern = {
  part: string;
  bpm?: number;
  /** Base UG subdivision denominator (before triplet `3/2` scaling). */
  denominator: number;
  /** Effective number of slots per bar after triplet scaling. */
  slotsPerBar: number;
  isTriplet: boolean;
  bars: StrummingBar[];
};

const MAX_BASE_DENOMINATOR = 32;
const STANDARD_DENOMINATORS = new Set([4, 6, 8, 12, 16]);
const IDLE_PLAYBACK_STATE: StrummingPlaybackState = {
  playingIndex: null,
  activeSlotIndex: null,
};

/** Maps a raw UG strumming code onto its stroke kind, falling back to `unknown` (pause visual/silence). */
export function decodeStrumStroke(code: unknown): StrumStroke {
  if (code === STRUM_CODE.DOWN) return "down";
  if (code === STRUM_CODE.UP) return "up";
  if (code === STRUM_CODE.ACCENTED_DOWN) return "accented-down";
  if (code === STRUM_CODE.ACCENTED_UP || code === STRUM_CODE.ACCENTED_UP_LEGACY) {
    return "accented-up";
  }
  if (code === STRUM_CODE.MUTED_DOWN) return "muted-down";
  if (
    code === STRUM_CODE.REST ||
    code === STRUM_CODE.REST_DOWN ||
    code === STRUM_CODE.REST_MUTED
  ) {
    return "rest";
  }
  return "unknown";
}

/**
 * Derives per-slot count labels, beat subdivision, and visual beam/bracket grouping for one bar
 * from a UG base `denominator` and `isTriplet` flag.
 */
export function deriveCountLabels(denominator: number, isTriplet = false): BarCountSpec {
  const slotsPerBar = effectiveSlotsPerBar(denominator, isTriplet);
  const beatSize = strummingSlotsPerBeat(denominator, isTriplet);

  if (isTriplet && beatSize === 6 && slotsPerBar % 6 === 0) {
    const beats = slotsPerBar / 6;
    const labels: string[] = [];
    for (let beat = 1; beat <= beats; beat += 1) {
      labels.push(String(beat), "", "", "&", "", "");
    }
    return { labels, beatSize, bracketSize: 3, isTripletBracket: true, beamStyle: "triplet" };
  }

  if (isTriplet && beatSize === 3 && slotsPerBar % 3 === 0) {
    const beats = slotsPerBar / 3;
    const labels: string[] = [];
    for (let beat = 1; beat <= beats; beat += 1) {
      labels.push(String(beat), "&", "a");
    }
    return { labels, beatSize, bracketSize: 3, isTripletBracket: true, beamStyle: "triplet" };
  }

  if (isTriplet && beatSize === 1.5 && slotsPerBar % 3 === 0) {
    const tripletGroups = slotsPerBar / 3;
    const labels: string[] = [];
    for (let group = 0; group < tripletGroups; group += 1) {
      labels.push(String(group * 2 + 1), "", "");
    }
    return { labels, beatSize, bracketSize: 3, isTripletBracket: true, beamStyle: "triplet" };
  }

  if (beatSize === 4) {
    const beats = slotsPerBar / 4;
    const labels: string[] = [];
    for (let beat = 1; beat <= beats; beat += 1) {
      labels.push(String(beat), "e", "&", "a");
    }
    return { labels, beatSize, bracketSize: 2, isTripletBracket: false, beamStyle: "double" };
  }

  if (beatSize === 2) {
    const beats = slotsPerBar / 2;
    const labels: string[] = [];
    for (let beat = 1; beat <= beats; beat += 1) {
      labels.push(String(beat), "&");
    }
    return { labels, beatSize, bracketSize: 2, isTripletBracket: false, beamStyle: "single" };
  }

  const labels: string[] = [];
  for (let beat = 1; beat <= slotsPerBar; beat += 1) {
    labels.push(String(beat));
  }
  return { labels, beatSize: 1, bracketSize: 1, isTripletBracket: false, beamStyle: "none" };
}

function resolveBaseDenominator(
  denominator: unknown,
  measureCount: number,
  isTriplet: boolean,
): number {
  if (
    typeof denominator === "number" &&
    Number.isInteger(denominator) &&
    denominator >= 1 &&
    denominator <= MAX_BASE_DENOMINATOR
  ) {
    return denominator;
  }
  if (isTriplet) {
    if (measureCount === 24 || (measureCount > 24 && measureCount % 24 === 0)) return 16;
    if (measureCount === 12 || (measureCount > 12 && measureCount % 12 === 0)) return 8;
    if (measureCount === 18 || (measureCount > 18 && measureCount % 18 === 0)) return 12;
    if (measureCount === 9) return 6;
    if (measureCount === 6) return 4;
  }
  if (STANDARD_DENOMINATORS.has(measureCount)) return measureCount;
  if (measureCount > 16 && measureCount % 16 === 0) return 16;
  if (measureCount > 8 && measureCount % 8 === 0) return 8;
  return Math.max(1, Math.min(measureCount, 8));
}

/**
 * Defensively validates and normalizes a single raw strumming pattern payload.
 * Returns `null` when measures are missing, empty, or contain no finite numeric codes.
 */
export function normalizeStrummingPattern(raw: unknown, songBpmFallback?: number): NormalizedStrummingPattern | null {
  if (!raw || typeof raw !== "object") return null;
  const candidate = raw as {
    part?: unknown;
    denominator?: unknown;
    bpm?: unknown;
    is_triplet?: unknown;
    measures?: unknown;
  };
  if (!Array.isArray(candidate.measures) || candidate.measures.length === 0) return null;
  const rawMeasures: unknown[] = candidate.measures;
  if (!rawMeasures.some((entry) => typeof entry === "number" && Number.isFinite(entry))) {
    return null;
  }

  const part = typeof candidate.part === "string" ? candidate.part.trim() : "";
  const bpm = typeof candidate.bpm === "number" ? songBpm(candidate.bpm) : songBpm(songBpmFallback);
  const isTriplet = Boolean(candidate.is_triplet);
  const denominator = resolveBaseDenominator(candidate.denominator, rawMeasures.length, isTriplet);
  const slotsPerBar = effectiveSlotsPerBar(denominator, isTriplet);
  const { labels, beatSize, bracketSize, isTripletBracket, beamStyle } = deriveCountLabels(
    denominator,
    isTriplet,
  );
  const downbeatStride = Number.isInteger(beatSize) ? beatSize : bracketSize;
  const groupSize = isTripletBracket ? bracketSize : beatSize;

  const bars: StrummingBar[] = [];
  for (let barStart = 0; barStart < rawMeasures.length; barStart += slotsPerBar) {
    const barSlice = rawMeasures.slice(barStart, barStart + slotsPerBar);
    const beats: StrummingBeat[] = [];
    for (let groupStart = 0; groupStart < barSlice.length; groupStart += groupSize) {
      const groupSlice = barSlice.slice(groupStart, groupStart + groupSize);
      const slots: StrummingSlot[] = groupSlice.map((entry, offset) => {
        const slotIndex = groupStart + offset;
        const code = typeof entry === "number" && Number.isFinite(entry) ? entry : null;
        return {
          index: barStart + slotIndex,
          code,
          stroke: decodeStrumStroke(code),
          label: labels[slotIndex] ?? String(slotIndex + 1),
          isDownbeat: slotIndex % downbeatStride === 0,
        };
      });
      beats.push({ slots });
    }
    bars.push({
      beats,
      beatSize,
      bracketSize,
      isTripletBracket,
      beamStyle,
      slotCount: barSlice.length,
    });
  }

  return { part, bpm, denominator, slotsPerBar, isTriplet, bars };
}

/** Filters and normalizes a raw `song.strummings` payload, dropping invalid entries. */
export function normalizeStrummingPatterns(raw: unknown, songBpmFallback?: number): NormalizedStrummingPattern[] {
  if (!Array.isArray(raw)) return [];
  const patterns: NormalizedStrummingPattern[] = [];
  for (const item of raw) {
    const normalized = normalizeStrummingPattern(item, songBpmFallback);
    if (normalized) patterns.push(normalized);
  }
  return patterns;
}

function spokenStroke(stroke: StrumStroke): string {
  switch (stroke) {
    case "down":
      return "down";
    case "up":
      return "up";
    case "accented-down":
      return "accented down";
    case "accented-up":
      return "accented up";
    case "muted-down":
      return "muted down";
    case "pause":
    case "unknown":
      return "pause";
    case "rest":
      return "rest";
  }
}

/** Builds a plain-text screen-reader description of a strumming pattern. */
export function describeStrummingPattern(pattern: NormalizedStrummingPattern): string {
  const title = pattern.part ? `${pattern.part} strumming` : "Strumming pattern";
  const prefix = pattern.bpm !== undefined ? `${title}, ${pattern.bpm} bpm` : title;
  if (pattern.bars.length === 1) {
    const strokes = pattern.bars[0].beats
      .flatMap((beat) => beat.slots)
      .map((slot) => spokenStroke(slot.stroke))
      .join(", ");
    return `${prefix}: ${strokes}`;
  }
  const barDescriptions = pattern.bars.map((bar, index) => {
    const strokes = bar.beats
      .flatMap((beat) => beat.slots)
      .map((slot) => spokenStroke(slot.stroke))
      .join(", ");
    return `bar ${index + 1}: ${strokes}`;
  });
  return `${prefix}: ${barDescriptions.join("; ")}`;
}

/** Builds the accessible label for a strumming pattern's play/stop toggle button. */
export function strummingPlayButtonLabel(
  pattern: NormalizedStrummingPattern,
  playing: boolean,
): string {
  const action = playing ? "Stop" : "Play";
  const subject = pattern.part ? `${pattern.part} strumming pattern` : "strumming pattern";
  return pattern.bpm !== undefined ? `${action} ${subject}, ${pattern.bpm} bpm` : `${action} ${subject}`;
}

type Props = {
  strummings?: StrummingPattern[] | unknown;
  /** Song BPM inherited by patterns without their own override. */
  songBpm?: number;
  /** Changes when the active song or version changes so active playback stops cleanly. */
  songKey?: string;
  /** Incremented by the parent when another audio source (such as the metronome) starts playing. */
  stopSignal?: number;
  /** Notifies the parent when strumming playback starts so competing audio can stop. */
  onPlayStart?: () => void;
  /** Optional playback state override used by deterministic markup tests. */
  playbackState?: StrummingPlaybackState;
};

/** Displays valid strumming patterns for the active song, hidden when none are usable. */
export function StrummingPatterns({
  strummings,
  songBpm: songBpmProp,
  songKey,
  stopSignal = 0,
  onPlayStart,
  playbackState,
}: Props) {
  const patterns = normalizeStrummingPatterns(strummings, songBpmProp);
  const [internalPlayback, setInternalPlayback] =
    useState<StrummingPlaybackState>(IDLE_PLAYBACK_STATE);
  const [patternsOpen, setPatternsOpen] = useState(false);
  const mountedRef = useRef(true);
  const onPlayStartRef = useRef(onPlayStart);
  onPlayStartRef.current = onPlayStart;
  const controllerRef = useRef<StrummingPlaybackController | null>(null);

  const getController = (): StrummingPlaybackController => {
    if (!controllerRef.current) {
      controllerRef.current = createStrummingPlaybackController(
        (next) => {
          if (mountedRef.current) setInternalPlayback(next);
        },
        {
          onPlayStart: () => onPlayStartRef.current?.(),
        },
      );
    }
    return controllerRef.current;
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.stop();
  }, [songKey, strummings]);

  useEffect(() => {
    if (stopSignal > 0) controllerRef.current?.stop();
  }, [stopSignal]);

  if (patterns.length === 0) return null;

  const activePlayback = playbackState ?? internalPlayback;

  return (
    <section
      className={`song-strumming-section${patternsOpen ? " is-open" : ""}`}
      dir="ltr"
      aria-label={patterns.length === 1 ? "Strumming pattern" : "Strumming patterns"}
    >
      <div className="song-strumming-heading">
        <span>STRUMMING PATTERN{patterns.length > 1 ? `S · ${patterns.length}` : ""}</span>
        <button
          type="button"
          className="song-strumming-toggle"
          aria-expanded={patternsOpen}
          aria-label={patternsOpen ? "Hide strumming patterns" : "Show strumming patterns"}
          onClick={() => setPatternsOpen((open) => !open)}
        >
          {patternsOpen ? "Hide" : "Show"}
        </button>
      </div>
      <ul className="strumming-list">
        {patterns.map((pattern, index) => {
          const description = describeStrummingPattern(pattern);
          const playable = pattern.bpm !== undefined;
          const isPlaying = playable && activePlayback.playingIndex === index;
          const showHead = Boolean(pattern.part || pattern.bpm !== undefined);

          return (
            <li
              key={`${pattern.part || "pattern"}-${pattern.bpm ?? "none"}-${index}`}
              className="strumming-pattern"
            >
              <figure className={`strumming-pattern-card${isPlaying ? " is-playing" : ""}`}>
                {showHead && (
                  <div className="strumming-pattern-head">
                    {playable && (
                      <button
                        type="button"
                        className={`strumming-play-button${isPlaying ? " is-playing" : ""}`}
                        aria-pressed={isPlaying}
                        aria-label={strummingPlayButtonLabel(pattern, isPlaying)}
                        title={isPlaying ? "Stop strumming pattern" : `Play at ${pattern.bpm} BPM`}
                        onClick={() => getController().toggle(index, pattern)}
                      >
                        {isPlaying ? <StopStrumIcon /> : <PlayStrumIcon />}
                      </button>
                    )}
                    {pattern.part && <span className="strumming-part">{pattern.part}</span>}
                    {pattern.bpm !== undefined && (
                      <span className="strumming-bpm">{pattern.bpm} bpm</span>
                    )}
                  </div>
                )}
                <div className="strumming-bars" role="img" aria-label={description}>
                  {pattern.bars.map((bar, barIndex) => {
                    const isDense = bar.slotCount > 8;
                    const isQuad = bar.slotCount > 16 && bar.beats.length !== 6;
                    return (
                      <span
                        key={barIndex}
                        className={`strumming-bar${isDense ? " is-dense" : ""}${isQuad ? " is-quad" : ""}${bar.bracketSize > 1 ? " has-brackets" : ""}`}
                        aria-hidden="true"
                      >
                        {bar.beats.map((beat, beatIndex) => (
                          <span
                            key={beatIndex}
                            className="strumming-beat"
                            style={{ "--beat-slots": beat.slots.length } as CSSProperties}
                          >
                            <span className="strumming-beat-slots">
                              {beat.slots.map((slot, slotIndex) => {
                                const isCurrent =
                                  isPlaying && activePlayback.activeSlotIndex === slot.index;
                                return (
                                  <span
                                    key={slotIndex}
                                    className={`strumming-slot strumming-slot--${slot.stroke}${isCurrent ? " is-current" : ""}`}
                                  >
                                    <span className="strumming-arrow">
                                      {slot.stroke === "accented-down" ? (
                                        <StrumAccentedDownArrow />
                                      ) : slot.stroke === "down" ? (
                                        <StrumDownArrow />
                                      ) : slot.stroke === "accented-up" ? (
                                        <StrumAccentedUpArrow />
                                      ) : slot.stroke === "up" ? (
                                        <StrumUpArrow />
                                      ) : slot.stroke === "muted-down" ? (
                                        <StrumMutedDownArrow />
                                      ) : slot.stroke === "rest" ? (
                                        <span className="strumming-rest-mark" />
                                      ) : (
                                        <StrumPauseMark />
                                      )}
                                    </span>
                                    <span
                                      className={`strumming-count${slot.isDownbeat ? " is-downbeat" : ""}`}
                                    >
                                      {slot.label}
                                    </span>
                                  </span>
                                );
                              })}
                            </span>
                            {renderBeatBrackets(bar, beat.slots.length)}
                          </span>
                        ))}
                      </span>
                    );
                  })}
                </div>
              </figure>
            </li>
          );
        })}
      </ul>
    </section>
  );
}

function renderBracketElement(
  beamStyle: StrumBeamStyle,
  groupSlots: number,
  key?: number,
  style?: CSSProperties,
) {
  if (beamStyle === "triplet" && groupSlots === 3) {
    return (
      <span
        key={key}
        className="strumming-beat-bracket strumming-beat-bracket--triplet"
        style={style}
      >
        <span className="strumming-triplet-num">3</span>
      </span>
    );
  }
  if (beamStyle === "double") {
    return (
      <span
        key={key}
        className="strumming-beat-bracket strumming-beat-bracket--double"
        style={style}
      />
    );
  }
  return (
    <span
      key={key}
      className="strumming-beat-bracket strumming-beat-bracket--single"
      style={style}
    />
  );
}

/**
 * Renders one beam bracket for each `bar.bracketSize` subgroup inside a beat.
 * Beats matching a single bracket render directly; beats containing multiple sub-beat
 * brackets (e.g., two eighth-note double-beam pairs per straight-16th beat) align them
 * on a matching slot grid.
 */
function renderBeatBrackets(bar: StrummingBar, slotCount: number) {
  if (bar.bracketSize <= 1 || slotCount <= 1) return null;
  if (slotCount <= bar.bracketSize) {
    return renderBracketElement(bar.beamStyle, slotCount);
  }
  const groups: number[] = [];
  for (let start = 0; start < slotCount; start += bar.bracketSize) {
    groups.push(Math.min(bar.bracketSize, slotCount - start));
  }
  return (
    <span
      className="strumming-beat-brackets"
      style={{ "--bracket-slots": bar.bracketSize } as CSSProperties}
    >
      {groups.map((groupSlots, groupIndex) =>
        groupSlots > 1
          ? renderBracketElement(
              bar.beamStyle,
              groupSlots,
              groupIndex,
              groupSlots !== bar.bracketSize
                ? ({ "--bracket-slots": groupSlots } as CSSProperties)
                : undefined,
            )
          : null,
      )}
    </span>
  );
}

function StrumDownArrow() {
  return (
    <svg className="strumming-arrow-svg" viewBox="0 0 12 18" aria-hidden="true" focusable="false">
      <path d="M6 2v13M2.5 11.5 6 15.5l3.5-4" />
    </svg>
  );
}

function StrumUpArrow() {
  return (
    <svg className="strumming-arrow-svg" viewBox="0 0 12 18" aria-hidden="true" focusable="false">
      <path d="M6 16V3M2.5 6.5 6 2.5l3.5 4" />
    </svg>
  );
}

function StrumAccentedDownArrow() {
  return (
    <svg
      className="strumming-arrow-svg strumming-accented-down-svg"
      viewBox="0 0 12 24"
      aria-hidden="true"
      focusable="false"
    >
      <path className="strumming-accent-mark" d="M3.4 1.4 8.6 3.6 3.4 5.8" />
      <path d="M6 8v13M2.5 17.5 6 21.5l3.5-4" />
    </svg>
  );
}

function StrumAccentedUpArrow() {
  return (
    <svg
      className="strumming-arrow-svg strumming-accented-up-svg"
      viewBox="0 0 12 24"
      aria-hidden="true"
      focusable="false"
    >
      <path className="strumming-accent-mark" d="M3.4 1.4 8.6 3.6 3.4 5.8" />
      <path d="M6 22V9M2.5 12.5 6 8.5l3.5 4" />
    </svg>
  );
}

function StrumMutedDownArrow() {
  return (
    <svg
      className="strumming-arrow-svg strumming-muted-down-svg"
      viewBox="0 0 12 24"
      aria-hidden="true"
      focusable="false"
    >
      <path className="strumming-mute-x" d="M3.8 1.2 8.2 5.6M8.2 1.2 3.8 5.6" />
      <path d="M6 8v13M2.5 17.5 6 21.5l3.5-4" />
    </svg>
  );
}

function StrumPauseMark() {
  return (
    <svg className="strumming-pause-mark" viewBox="0 0 12 18" aria-hidden="true" focusable="false">
      <path d="M4.2 4.5v9M7.8 4.5v9" />
    </svg>
  );
}

function PlayStrumIcon() {
  return (
    <svg className="strumming-play-icon" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <path d="M3.2 2 10.2 6 3.2 10Z" />
    </svg>
  );
}

function StopStrumIcon() {
  return (
    <svg className="strumming-stop-icon" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <rect x="2.5" y="2.5" width="7" height="7" rx="1.2" />
    </svg>
  );
}
