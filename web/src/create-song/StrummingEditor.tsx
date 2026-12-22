/**
 * Strumming pattern editing for the song editor.
 *
 * Patterns are edited one at a time in a dialog opened from the editor
 * toolbar; existing patterns show as a compact list with edit/remove.
 * A stroke palette acts as a brush: pick a stroke, then tap or drag across
 * slots to paint it. Keyboard: arrows move/write strokes (see
 * `strumKeyAction`), Space writes a rest; each write advances the cursor.
 * The pattern can be played back in the dialog at its effective BPM. Codes match the UG measure codes the reader renders
 * (202 rest, 1 down, 101 up, 3 accented down, 103 accented up, 2 muted).
 *
 * A pattern without a `bpm` inherits the song BPM; only an explicit
 * override is stored.
 */
import { useEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent, type PointerEvent as ReactPointerEvent } from 'react';
import type { StrummingPattern } from '../types';
import { normalizeStrummingPattern } from '../song-page/StrummingPatterns';
import { createStrummingPlaybackController, type StrummingPlaybackController } from '../song-page/strummingPlayback';

export const STRUM_CYCLE = [202, 1, 101, 3, 103, 2] as const;

/** Palette order: most-used strokes first. */
export const STRUM_PALETTE = [1, 101, 202, 3, 103, 2] as const;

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

/** New pattern: no part name yet, BPM inherited from the song. */
export function newStrummingPattern(): StrummingPattern {
  return { part: '', denominator: 8, is_triplet: false, measures: Array(8).fill(202) };
}

/** Paints `code` into one slot, returning a new measures array. */
export function paintStrumSlot(measures: number[], slotIndex: number, code: number): number[] {
  if (measures[slotIndex] === code) return measures;
  return measures.map((value, index) => (index === slotIndex ? code : value));
}

/** Keyboard action in the slot grid: write a code, or move the cursor. */
export type StrumKeyAction = { type: 'write'; code: number } | { type: 'move'; delta: number };

/**
 * Maps a key press to a grid action. ArrowDown/ArrowUp (or D/U) write
 * down/up strokes, Shift adds the accent, Space or `.` writes a rest/pause,
 * X or M writes muted, ArrowLeft/ArrowRight move the cursor.
 */
export function strumKeyAction(key: string, shiftKey = false): StrumKeyAction | null {
  switch (key) {
    case 'ArrowLeft': return { type: 'move', delta: -1 };
    case 'ArrowRight': return { type: 'move', delta: 1 };
    case 'ArrowDown': return { type: 'write', code: shiftKey ? 3 : 1 };
    case 'ArrowUp': return { type: 'write', code: shiftKey ? 103 : 101 };
    case ' ': case 'Spacebar': case '.': return { type: 'write', code: 202 };
    default: break;
  }
  switch (key.toLowerCase()) {
    case 'd': return { type: 'write', code: shiftKey ? 3 : 1 };
    case 'u': return { type: 'write', code: shiftKey ? 103 : 101 };
    case 'x': case 'm': return { type: 'write', code: 2 };
    default: return null;
  }
}

/** Cursor index after writing/moving, clamped to the grid (no wrap). */
export function nextStrumCursor(current: number, action: StrumKeyAction, slotCount: number): number {
  const delta = action.type === 'write' ? 1 : action.delta;
  return Math.min(Math.max(current + delta, 0), Math.max(slotCount - 1, 0));
}

/** Compact glyph summary of a pattern for list rows, e.g. ">↓ – ↓ ↑". */
export function strummingSummary(pattern: StrummingPattern): string {
  return pattern.measures.map((code) => STRUM_GLYPHS[code]?.glyph ?? '–').join(' ');
}

function Segmented<T extends string | number>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="strumming-field">
      <span className="strumming-field-label">{label}</span>
      <div className="strumming-segmented" role="group" aria-label={label}>
        {options.map((option) => (
          <button
            key={String(option.value)}
            type="button"
            aria-pressed={option.value === value}
            className={option.value === value ? 'is-active' : ''}
            onClick={() => onChange(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>
    </div>
  );
}

/**
 * Modal editor for a single pattern. Edits apply live through `onChange`;
 * Done, Escape, or the backdrop closes.
 */
export function StrummingPatternDialog({
  pattern,
  songBpm,
  onChange,
  onRemove,
  onClose,
}: {
  pattern: StrummingPattern;
  /** Current song BPM, inherited unless the pattern overrides it. */
  songBpm: number;
  onChange: (pattern: StrummingPattern) => void;
  onRemove: () => void;
  onClose: () => void;
}) {
  const [brush, setBrush] = useState<number>(1);
  const [cursor, setCursor] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [activeSlot, setActiveSlot] = useState<number | null>(null);
  const slotRefs = useRef(new Map<number, HTMLButtonElement>());
  const playbackRef = useRef<StrummingPlaybackController | null>(null);
  const playingRef = useRef(false);
  const paintingRef = useRef(false);
  const paintedRef = useRef(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const perBar = slotsPerBar(pattern.denominator, pattern.is_triplet);
  const bars = Math.max(1, Math.round(pattern.measures.length / perBar));
  const overridesBpm = pattern.bpm != null;

  useEffect(() => {
    dialogRef.current?.querySelector<HTMLElement>('input, button')?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        event.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  useEffect(() => () => playbackRef.current?.dispose(), []);

  const startPlayback = () => {
    const normalized = normalizeStrummingPattern(pattern, songBpm);
    if (!normalized) return;
    playbackRef.current ??= createStrummingPlaybackController((state) => {
      playingRef.current = state.playingIndex !== null;
      setPlaying(state.playingIndex !== null);
      setActiveSlot(state.activeSlotIndex);
    });
    playbackRef.current.stop();
    playbackRef.current.toggle(0, normalized);
  };
  const togglePlayback = () => {
    if (playingRef.current) playbackRef.current?.stop();
    else startPlayback();
  };
  // Keep the loop in sync with edits while playing.
  const patternKey = `${pattern.measures.join(',')}|${pattern.denominator}|${pattern.is_triplet}|${pattern.bpm ?? songBpm}`;
  const lastPatternKeyRef = useRef(patternKey);
  useEffect(() => {
    if (lastPatternKeyRef.current === patternKey) return;
    lastPatternKeyRef.current = patternKey;
    if (playingRef.current) startPlayback();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [patternKey]);

  const paint = (slotIndex: number) => {
    const measures = paintStrumSlot(pattern.measures, slotIndex, brush);
    if (measures !== pattern.measures) onChange({ ...pattern, measures });
  };

  const slotIndexFromPoint = (clientX: number, clientY: number): number | null => {
    const node = document.elementFromPoint(clientX, clientY)?.closest<HTMLElement>('[data-strum-slot]');
    if (!node || !dialogRef.current?.contains(node)) return null;
    const index = Number(node.dataset.strumSlot);
    return Number.isInteger(index) ? index : null;
  };

  const startPaint = (event: ReactPointerEvent, slotIndex: number) => {
    if (!event.isPrimary || event.button !== 0) return;
    paintingRef.current = true;
    paintedRef.current = true;
    paint(slotIndex);
  };
  const movePaint = (event: ReactPointerEvent) => {
    if (!paintingRef.current) return;
    const slotIndex = slotIndexFromPoint(event.clientX, event.clientY);
    if (slotIndex !== null) paint(slotIndex);
  };
  const endPaint = () => {
    paintingRef.current = false;
  };

  const focusSlot = (index: number) => {
    setCursor(index);
    slotRefs.current.get(index)?.focus();
  };
  const onGridKeyDown = (event: ReactKeyboardEvent) => {
    if (event.metaKey || event.ctrlKey || event.altKey) return;
    const slotNode = (event.target as HTMLElement).closest<HTMLElement>('[data-strum-slot]');
    if (!slotNode) return;
    const action = strumKeyAction(event.key, event.shiftKey);
    if (!action) return;
    event.preventDefault();
    const current = Number(slotNode.dataset.strumSlot);
    if (action.type === 'write') {
      onChange({ ...pattern, measures: paintStrumSlot(pattern.measures, current, action.code) });
    }
    focusSlot(nextStrumCursor(current, action, pattern.measures.length));
  };

  return (
    <div className="strumming-dialog-backdrop" onClick={onClose}>
      <div
        ref={dialogRef}
        className="strumming-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Edit strumming pattern"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="strumming-dialog-head">
          <h3>Strumming pattern</h3>
          <button type="button" className="strumming-dialog-close" aria-label="Close" onClick={onClose}>
            ×
          </button>
        </div>

        <div className="strumming-dialog-controls">
          <label className="strumming-field strumming-part-field">
            <span className="strumming-field-label">Part</span>
            <input
              type="text"
              value={pattern.part}
              maxLength={60}
              placeholder="Part name (e.g. Chorus)"
              onChange={(event) => onChange({ ...pattern, part: event.target.value })}
            />
          </label>
          <Segmented
            label="Slots per bar"
            value={pattern.denominator}
            options={[
              { value: 4, label: '4' },
              { value: 8, label: '8' },
              { value: 16, label: '16' },
            ]}
            onChange={(denominator) => {
              const next = { ...pattern, denominator };
              onChange({ ...next, measures: resizeMeasures(next, bars) });
            }}
          />
          <Segmented
            label="Bars"
            value={bars}
            options={[1, 2, 3, 4].map((count) => ({ value: count, label: String(count) }))}
            onChange={(count) => onChange({ ...pattern, measures: resizeMeasures(pattern, count) })}
          />
          <div className="strumming-field">
            <span className="strumming-field-label">Feel</span>
            <button
              type="button"
              className={`strumming-toggle${pattern.is_triplet ? ' is-active' : ''}`}
              aria-pressed={pattern.is_triplet}
              onClick={() => {
                const next = { ...pattern, is_triplet: !pattern.is_triplet };
                onChange({ ...next, measures: resizeMeasures(next, bars) });
              }}
            >
              Triplets
            </button>
          </div>
        </div>

        <div className="strumming-bpm-row">
          <label className="strumming-override">
            <input
              type="checkbox"
              checked={overridesBpm}
              onChange={(event) =>
                onChange(
                  event.target.checked
                    ? { ...pattern, bpm: songBpm }
                    : { ...pattern, bpm: undefined },
                )
              }
            />
            Override BPM
          </label>
          {overridesBpm ? (
            <input
              type="number"
              className="strumming-bpm-input"
              aria-label="Pattern BPM"
              min={30}
              max={300}
              value={pattern.bpm}
              onChange={(event) => {
                const bpm = Number(event.target.value);
                if (Number.isInteger(bpm)) {
                  onChange({ ...pattern, bpm: Math.min(300, Math.max(30, bpm)) });
                }
              }}
            />
          ) : (
            <span className="strumming-bpm-inherited">Uses song BPM ({songBpm})</span>
          )}
        </div>

        <div className="strumming-palette" role="group" aria-label="Stroke brush">
          {STRUM_PALETTE.map((code) => {
            const info = STRUM_GLYPHS[code];
            return (
              <button
                key={code}
                type="button"
                aria-pressed={brush === code}
                aria-label={`Paint ${info.label}`}
                className={`strumming-brush${brush === code ? ' is-active' : ''}`}
                onClick={() => setBrush(code)}
              >
                <span className="strumming-brush-glyph">{info.glyph}</span>
                <span className="strumming-brush-label">{info.label}</span>
              </button>
            );
          })}
        </div>
        <p className="strumming-dialog-hint">
          Pick a stroke, then tap or drag to paint. Keyboard: click a slot, then ↓ down, ↑ up (Shift = accent), Space rest, X muted — each key writes and moves to the next slot. ←/→ move.
        </p>

        <div
          className="strumming-editor-grid"
          dir="ltr"
          style={{ gridTemplateColumns: `repeat(${perBar}, minmax(0, 1fr))` }}
          onPointerMove={movePaint}
          onPointerUp={endPaint}
          onPointerCancel={endPaint}
          onPointerLeave={endPaint}
          onKeyDown={onGridKeyDown}
        >
          {pattern.measures.map((code, slotIndex) => {
            const info = STRUM_GLYPHS[code] ?? STRUM_GLYPHS[202];
            return (
              <button
                key={slotIndex}
                ref={(node) => { if (node) slotRefs.current.set(slotIndex, node); else slotRefs.current.delete(slotIndex); }}
                type="button"
                data-strum-slot={slotIndex}
                className={`strumming-editor-slot${code === 202 ? ' is-rest' : ''}${slotIndex > 0 && slotIndex % perBar === 0 ? ' is-bar-start' : ''}${slotIndex === cursor ? ' is-cursor' : ''}${slotIndex === activeSlot ? ' is-playing' : ''}`}
                onFocus={() => setCursor(slotIndex)}
                aria-label={`Slot ${slotIndex + 1}: ${info.label}. Paint ${STRUM_GLYPHS[brush].label}, or press Enter to cycle.`}
                onPointerDown={(event) => startPaint(event, slotIndex)}
                onClick={() => {
                  // Pointer painting already applied; keyboard activation cycles.
                  if (paintedRef.current) {
                    paintedRef.current = false;
                    return;
                  }
                  onChange({
                    ...pattern,
                    measures: paintStrumSlot(pattern.measures, slotIndex, nextStrumCode(code)),
                  });
                }}
              >
                {info.glyph}
              </button>
            );
          })}
        </div>

        <div className="strumming-dialog-actions">
          <button
            type="button"
            className={`strumming-play${playing ? ' is-playing' : ''}`}
            aria-pressed={playing}
            aria-label={playing ? 'Stop pattern playback' : `Play pattern at ${pattern.bpm ?? songBpm} bpm`}
            onClick={togglePlayback}
          >
            {playing ? '■ Stop' : '▶ Play'}
          </button>
          <button type="button" className="strumming-remove" onClick={onRemove}>
            Remove pattern
          </button>
          <button type="button" className="primary strumming-done" onClick={onClose}>
            Done
          </button>
        </div>
      </div>
    </div>
  );
}

/** Compact list of existing patterns with edit/remove, shown near the toolbar. */
export function StrummingPatternList({
  patterns,
  songBpm,
  onEdit,
  onRemove,
}: {
  patterns: StrummingPattern[];
  songBpm: number;
  onEdit: (index: number) => void;
  onRemove: (index: number) => void;
}) {
  if (patterns.length === 0) return null;
  return (
    <ul className="strumming-pattern-list" aria-label="Strumming patterns">
      {patterns.map((pattern, index) => (
        <li key={index} className="strumming-pattern-row">
          <button
            type="button"
            className="strumming-pattern-open"
            aria-label={`Edit strumming pattern ${pattern.part || index + 1}`}
            onClick={() => onEdit(index)}
          >
            <span className="strumming-pattern-name">{pattern.part || 'Strumming pattern'}</span>
            <span className="strumming-pattern-summary" dir="ltr">{strummingSummary(pattern)}</span>
            <span className="strumming-pattern-bpm">{pattern.bpm ?? songBpm} bpm</span>
          </button>
          <button
            type="button"
            className="strumming-pattern-remove"
            aria-label={`Remove strumming pattern ${pattern.part || index + 1}`}
            onClick={() => onRemove(index)}
          >
            ×
          </button>
        </li>
      ))}
    </ul>
  );
}
