/**
 * Strumming pattern editor for the song editor.
 *
 * Each pattern is a grid of slots; tapping a slot cycles rest → down → up →
 * accented down → accented up → muted down, stored with the same UG measure
 * codes the reader renders (202, 1, 101, 3, 103, 2).
 */
import type { StrummingPattern } from '../types';

export const STRUM_CYCLE = [202, 1, 101, 3, 103, 2] as const;

export const STRUM_GLYPHS: Record<number, { glyph: string; label: string }> = {
  202: { glyph: '–', label: 'rest' },
  1: { glyph: '↓', label: 'down' },
  101: { glyph: '↑', label: 'up' },
  3: { glyph: '>↓', label: 'accented down' },
  103: { glyph: '>↑', label: 'accented up' },
  2: { glyph: 'x↓', label: 'muted down' },
};

/** Next code in the tap cycle; unknown codes restart at rest. */
export function nextStrumCode(code: number): number {
  const index = (STRUM_CYCLE as readonly number[]).indexOf(code);
  return STRUM_CYCLE[(index + 1) % STRUM_CYCLE.length];
}

/** Effective slots in one bar for a denominator/triplet pair. */
export function slotsPerBar(denominator: number, isTriplet: boolean): number {
  return isTriplet ? Math.round(denominator * 1.5) : denominator;
}

/** Resizes measures to bars × slots-per-bar, preserving existing strokes. */
export function resizeMeasures(pattern: StrummingPattern, bars: number): number[] {
  const total = slotsPerBar(pattern.denominator, pattern.is_triplet) * bars;
  return Array.from({ length: total }, (_, index) => pattern.measures[index] ?? 202);
}

export function newStrummingPattern(bpm: number): StrummingPattern {
  return { part: 'Pattern', denominator: 8, bpm, is_triplet: false, measures: Array(8).fill(202) };
}

export function StrummingEditor({
  patterns,
  defaultBpm,
  onChange,
}: {
  patterns: StrummingPattern[];
  defaultBpm: number;
  onChange: (patterns: StrummingPattern[]) => void;
}) {
  const update = (index: number, next: StrummingPattern) =>
    onChange(patterns.map((pattern, i) => (i === index ? next : pattern)));

  return (
    <section className="strumming-editor" aria-label="Strumming patterns">
      <div className="strumming-editor-head">
        <h3>Strumming patterns</h3>
        <button
          type="button"
          className="create-tool-btn"
          onClick={() => onChange([...patterns, newStrummingPattern(defaultBpm)])}
        >
          + Pattern
        </button>
      </div>
      {patterns.length === 0 && (
        <p className="strumming-editor-hint">Add a pattern, then tap slots to cycle rest, down, up, accents, and muted strokes.</p>
      )}
      {patterns.map((pattern, patternIndex) => {
        const perBar = slotsPerBar(pattern.denominator, pattern.is_triplet);
        const bars = Math.max(1, Math.round(pattern.measures.length / perBar));
        return (
          <div className="strumming-editor-pattern" key={patternIndex}>
            <div className="strumming-editor-controls">
              <input
                type="text"
                aria-label="Pattern part name"
                value={pattern.part}
                maxLength={60}
                placeholder="Part (e.g. Chorus)"
                onChange={(event) => update(patternIndex, { ...pattern, part: event.target.value })}
              />
              <label>
                BPM
                <input
                  type="number"
                  min={30}
                  max={300}
                  value={pattern.bpm}
                  onChange={(event) => {
                    const bpm = Number(event.target.value);
                    if (Number.isInteger(bpm)) update(patternIndex, { ...pattern, bpm: Math.min(300, Math.max(30, bpm)) });
                  }}
                />
              </label>
              <label>
                Slots
                <select
                  value={pattern.denominator}
                  onChange={(event) => {
                    const next = { ...pattern, denominator: Number(event.target.value) };
                    update(patternIndex, { ...next, measures: resizeMeasures(next, bars) });
                  }}
                >
                  <option value={4}>4 (quarters)</option>
                  <option value={8}>8 (eighths)</option>
                  <option value={16}>16 (sixteenths)</option>
                </select>
              </label>
              <label className="strumming-editor-check">
                <input
                  type="checkbox"
                  checked={pattern.is_triplet}
                  onChange={(event) => {
                    const next = { ...pattern, is_triplet: event.target.checked };
                    update(patternIndex, { ...next, measures: resizeMeasures(next, bars) });
                  }}
                />
                Triplets
              </label>
              <label>
                Bars
                <select
                  value={bars}
                  onChange={(event) => update(patternIndex, { ...pattern, measures: resizeMeasures(pattern, Number(event.target.value)) })}
                >
                  {[1, 2, 3, 4].map((count) => <option key={count} value={count}>{count}</option>)}
                </select>
              </label>
              <button
                type="button"
                className="strumming-editor-remove"
                aria-label={`Remove ${pattern.part || 'pattern'}`}
                onClick={() => onChange(patterns.filter((_, i) => i !== patternIndex))}
              >
                Remove
              </button>
            </div>
            <div
              className="strumming-editor-grid"
              dir="ltr"
              style={{ gridTemplateColumns: `repeat(${perBar}, minmax(0, 1fr))` }}
            >
              {pattern.measures.map((code, slotIndex) => {
                const info = STRUM_GLYPHS[code] ?? STRUM_GLYPHS[202];
                return (
                  <button
                    key={slotIndex}
                    type="button"
                    className={`strumming-editor-slot${code === 202 ? ' is-rest' : ''}`}
                    aria-label={`Slot ${slotIndex + 1}: ${info.label}. Tap to change.`}
                    onClick={() => update(patternIndex, {
                      ...pattern,
                      measures: pattern.measures.map((value, i) => (i === slotIndex ? nextStrumCode(value) : value)),
                    })}
                  >
                    {info.glyph}
                  </button>
                );
              })}
            </div>
          </div>
        );
      })}
    </section>
  );
}
