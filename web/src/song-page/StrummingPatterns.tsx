/**
 * Song-page strumming pattern display and defensive UG strumming payload normalization.
 *
 * Responsibilities and invariants:
 * - Renders only when at least one valid strumming pattern with numeric measure slots exists.
 * - Always renders left-to-right (`dir="ltr"`) regardless of song lyric direction.
 * - Verified Ultimate Guitar measure codes: `1` (downstroke), `101` (upstroke), `202` (rest).
 *   Other numeric codes observed in the wild (e.g. 2, 3, 201, 203, 1101) have unverified
 *   mute/accent semantics and are rendered as generic muted marks without failing.
 * - Count labels and beat groupings are derived from `denominator` (slots per bar) and
 *   `is_triplet`:
 *     - `is_triplet` with multiple of 3 (6, 12, 9, 3): `1 & a 2 & a ...` (`beatSize = 3`)
 *     - `denominator = 16` (or non-triplet multiples of 4 other than 4/8, e.g. 12): `1 e & a ...` (`beatSize = 4`)
 *     - `denominator = 8` (or non-triplet even >= 6, e.g. 6): `1 & 2 & ...` (`beatSize = 2`)
 *     - `denominator = 4` (or <= 4 / odd fallback): `1 2 3 4 ...` (`beatSize = 1`)
 * - Clicking a pattern with a usable BPM sets the shared song-page metronome tempo and opens
 *   the metronome panel/section/modal so the header BPM chip stays synchronized.
 */
import type { CSSProperties } from "react";
import { songBpm } from "../tempo";
import type { StrummingPattern } from "../types";
import "./strumming-patterns.css";

/** Known Ultimate Guitar strumming stroke codes. */
export const STRUM_CODE = {
  DOWN: 1,
  UP: 101,
  REST: 202,
} as const;

export type StrumStroke = "down" | "up" | "rest" | "unknown";

export type BarCountSpec = {
  /** Count label for each slot in one bar. */
  labels: string[];
  /** Number of slots per beat group (`1` means no multi-slot beat bracket). */
  beatSize: number;
};

export type StrummingSlot = {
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
  slotCount: number;
};

export type NormalizedStrummingPattern = {
  part: string;
  bpm?: number;
  denominator: number;
  isTriplet: boolean;
  bars: StrummingBar[];
};

const MAX_SLOTS_PER_BAR = 32;
const STANDARD_DENOMINATORS = new Set([4, 6, 8, 12, 16]);

/** Maps a raw UG strumming code onto a verified stroke or generic unknown mark. */
export function decodeStrumStroke(code: unknown): StrumStroke {
  if (code === STRUM_CODE.DOWN) return "down";
  if (code === STRUM_CODE.UP) return "up";
  if (code === STRUM_CODE.REST) return "rest";
  return "unknown";
}

/**
 * Derives per-slot count labels and beat-group size for one bar from `denominator`
 * (slots per bar) and `isTriplet`.
 */
export function deriveCountLabels(slotsPerBar: number, isTriplet = false): BarCountSpec {
  const count = Number.isInteger(slotsPerBar) && slotsPerBar > 0 ? slotsPerBar : 8;

  if (isTriplet && count >= 3 && count % 3 === 0) {
    const beats = count / 3;
    const labels: string[] = [];
    for (let beat = 1; beat <= beats; beat += 1) {
      labels.push(String(beat), "&", "a");
    }
    return { labels, beatSize: 3 };
  }

  if (count === 16 || (count >= 12 && count % 4 === 0)) {
    const beats = count / 4;
    const labels: string[] = [];
    for (let beat = 1; beat <= beats; beat += 1) {
      labels.push(String(beat), "e", "&", "a");
    }
    return { labels, beatSize: 4 };
  }

  if (count >= 6 && count % 2 === 0) {
    const beats = count / 2;
    const labels: string[] = [];
    for (let beat = 1; beat <= beats; beat += 1) {
      labels.push(String(beat), "&");
    }
    return { labels, beatSize: 2 };
  }

  const labels: string[] = [];
  for (let beat = 1; beat <= count; beat += 1) {
    labels.push(String(beat));
  }
  return { labels, beatSize: 1 };
}

function resolveSlotsPerBar(denominator: unknown, measureCount: number): number {
  if (
    typeof denominator === "number" &&
    Number.isInteger(denominator) &&
    denominator >= 1 &&
    denominator <= MAX_SLOTS_PER_BAR
  ) {
    return denominator;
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
export function normalizeStrummingPattern(raw: unknown): NormalizedStrummingPattern | null {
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
  const bpm = typeof candidate.bpm === "number" ? songBpm(candidate.bpm) : undefined;
  const isTriplet = Boolean(candidate.is_triplet);
  const slotsPerBar = resolveSlotsPerBar(candidate.denominator, rawMeasures.length);
  const { labels, beatSize } = deriveCountLabels(slotsPerBar, isTriplet);

  const bars: StrummingBar[] = [];
  for (let barStart = 0; barStart < rawMeasures.length; barStart += slotsPerBar) {
    const barSlice = rawMeasures.slice(barStart, barStart + slotsPerBar);
    const beats: StrummingBeat[] = [];
    for (let beatStart = 0; beatStart < barSlice.length; beatStart += beatSize) {
      const beatSlice = barSlice.slice(beatStart, beatStart + beatSize);
      const slots: StrummingSlot[] = beatSlice.map((entry, offset) => {
        const slotIndex = beatStart + offset;
        const code = typeof entry === "number" && Number.isFinite(entry) ? entry : null;
        return {
          code,
          stroke: decodeStrumStroke(code),
          label: labels[slotIndex] ?? String(slotIndex + 1),
          isDownbeat: offset === 0,
        };
      });
      beats.push({ slots });
    }
    bars.push({ beats, beatSize, slotCount: barSlice.length });
  }

  return { part, bpm, denominator: slotsPerBar, isTriplet, bars };
}

/** Filters and normalizes a raw `song.strummings` payload, dropping invalid entries. */
export function normalizeStrummingPatterns(raw: unknown): NormalizedStrummingPattern[] {
  if (!Array.isArray(raw)) return [];
  const patterns: NormalizedStrummingPattern[] = [];
  for (const item of raw) {
    const normalized = normalizeStrummingPattern(item);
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
    case "rest":
      return "rest";
    case "unknown":
      return "other";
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

/**
 * Applies a clicked strumming pattern's tempo to the song page's shared metronome state
 * and opens the metronome so the header BPM chip and metronome remain in sync.
 */
export function applyStrummingPatternBpm(
  patternBpm: number | undefined,
  actions: {
    setBpm: (value: number) => void;
    setShowMetronome: (open: boolean) => void;
  },
): boolean {
  const usable = songBpm(patternBpm);
  if (usable === undefined) return false;
  actions.setBpm(usable);
  actions.setShowMetronome(true);
  return true;
}

type Props = {
  strummings?: StrummingPattern[] | unknown;
  activeBpm?: number;
  metronomeOpen?: boolean;
  onSelectBpm?: (bpm: number) => void;
};

/** Displays valid strumming patterns for the active song, hidden when none are usable. */
export function StrummingPatterns({
  strummings,
  activeBpm,
  metronomeOpen = false,
  onSelectBpm,
}: Props) {
  const patterns = normalizeStrummingPatterns(strummings);
  if (patterns.length === 0) return null;

  return (
    <section
      className="song-strumming-section"
      dir="ltr"
      aria-label={patterns.length === 1 ? "Strumming pattern" : "Strumming patterns"}
    >
      <div className="song-strumming-heading">
        <span>STRUMMING PATTERN</span>
      </div>
      <ul className="strumming-list">
        {patterns.map((pattern, index) => {
          const description = describeStrummingPattern(pattern);
          const interactive = pattern.bpm !== undefined && Boolean(onSelectBpm);
          const active = interactive && metronomeOpen && activeBpm === pattern.bpm;
          const showHead = Boolean(pattern.part || pattern.bpm !== undefined);

          const body = (
            <>
              {showHead && (
                <span className="strumming-pattern-head" aria-hidden="true">
                  {interactive && <PlayTempoIcon />}
                  {pattern.part && <span className="strumming-part">{pattern.part}</span>}
                  {pattern.bpm !== undefined && (
                    <span className="strumming-bpm">{pattern.bpm} bpm</span>
                  )}
                </span>
              )}
              <span className="strumming-bars" aria-hidden="true">
                {pattern.bars.map((bar, barIndex) => (
                  <span
                    key={barIndex}
                    className={`strumming-bar${bar.slotCount > 8 ? " is-dense" : ""}${bar.beatSize > 1 ? " has-brackets" : ""}`}
                  >
                    {bar.beats.map((beat, beatIndex) => (
                      <span
                        key={beatIndex}
                        className="strumming-beat"
                        style={{ "--beat-slots": beat.slots.length } as CSSProperties}
                      >
                        <span className="strumming-beat-slots">
                          {beat.slots.map((slot, slotIndex) => (
                            <span
                              key={slotIndex}
                              className={`strumming-slot strumming-slot--${slot.stroke}`}
                            >
                              <span className="strumming-arrow">
                                {slot.stroke === "down" ? (
                                  <StrumDownArrow />
                                ) : slot.stroke === "up" ? (
                                  <StrumUpArrow />
                                ) : slot.stroke === "rest" ? (
                                  <span className="strumming-rest-mark" />
                                ) : (
                                  <span className="strumming-unknown-mark" />
                                )}
                              </span>
                              <span
                                className={`strumming-count${slot.isDownbeat ? " is-downbeat" : ""}`}
                              >
                                {slot.label}
                              </span>
                            </span>
                          ))}
                        </span>
                        {bar.beatSize > 1 && beat.slots.length > 1 && (
                          <span className="strumming-beat-bracket" />
                        )}
                      </span>
                    ))}
                  </span>
                ))}
              </span>
            </>
          );

          return (
            <li key={`${pattern.part || "pattern"}-${pattern.bpm ?? "none"}-${index}`} className="strumming-pattern">
              {interactive ? (
                <button
                  type="button"
                  className={`strumming-pattern-card is-interactive${active ? " is-active" : ""}`}
                  aria-label={`${description}. Set metronome to ${pattern.bpm} bpm`}
                  title={`Set metronome to ${pattern.bpm} BPM`}
                  onClick={() => onSelectBpm?.(pattern.bpm!)}
                >
                  {body}
                </button>
              ) : (
                <div className="strumming-pattern-card" role="img" aria-label={description}>
                  {body}
                </div>
              )}
            </li>
          );
        })}
      </ul>
    </section>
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

function PlayTempoIcon() {
  return (
    <svg className="strumming-play-icon" viewBox="0 0 12 12" aria-hidden="true" focusable="false">
      <path d="M3 2.2 10 6 3 9.8Z" />
    </svg>
  );
}
