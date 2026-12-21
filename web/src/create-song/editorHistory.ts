/**
 * Self-contained undo/redo history stack and keyboard shortcut resolution
 * for the controlled Create Song textarea.
 *
 * Invariants:
 * - `entries` always contains at least one snapshot and `0 <= index < entries.length`.
 * - `entries.length` never exceeds `maxEntries`.
 * - Selection indices on every stored snapshot are clamped to `[0, value.length]`.
 */

export const DEFAULT_MAX_HISTORY = 100;
export const TYPING_COALESCE_MS = 800;

export type EditorSelection = {
  selectionStart: number;
  selectionEnd: number;
};

export type EditorSnapshot = EditorSelection & {
  value: string;
};

export type HistoryEditKind = 'typing' | 'discrete';

export type TypingDirection = 'insert' | 'delete';

export type EditorHistoryState = {
  entries: EditorSnapshot[];
  index: number;
  lastTypingAt: number | null;
  lastTypingDirection: TypingDirection | null;
};

export type RecordEditOptions = {
  kind?: HistoryEditKind;
  now?: number;
  coalesceMs?: number;
  maxEntries?: number;
  beforeSelection?: EditorSelection;
};

export type HistoryStepResult = {
  state: EditorHistoryState;
  snapshot: EditorSnapshot | null;
};

export type UndoShortcutAction = 'undo' | 'redo' | null;

export type ShortcutKeyEventLike = {
  key: string;
  code?: string;
  ctrlKey: boolean;
  metaKey: boolean;
  shiftKey: boolean;
  altKey: boolean;
};

export type EditableTargetLike = {
  tagName?: string;
  isContentEditable?: boolean;
};

function clampSelection(value: string, selectionStart: number, selectionEnd: number): EditorSelection {
  const max = value.length;
  const start = Math.max(0, Math.min(max, selectionStart));
  const end = Math.max(start, Math.min(max, selectionEnd));
  return { selectionStart: start, selectionEnd: end };
}

function normalizeSnapshot(snapshot: EditorSnapshot): EditorSnapshot {
  const selection = clampSelection(snapshot.value, snapshot.selectionStart, snapshot.selectionEnd);
  return {
    value: snapshot.value,
    selectionStart: selection.selectionStart,
    selectionEnd: selection.selectionEnd,
  };
}

/** Creates an initial history stack seeded with the starting editor text and selection. */
export function createEditorHistory(
  value: string,
  selectionStart: number = value.length,
  selectionEnd: number = selectionStart,
): EditorHistoryState {
  return {
    entries: [normalizeSnapshot({ value, selectionStart, selectionEnd })],
    index: 0,
    lastTypingAt: null,
    lastTypingDirection: null,
  };
}

/** Returns true when at least one earlier snapshot is available to restore. */
export function canUndoHistory(state: EditorHistoryState): boolean {
  return state.index > 0;
}

/** Returns true when at least one undone snapshot is available to reapply. */
export function canRedoHistory(state: EditorHistoryState): boolean {
  return state.index < state.entries.length - 1;
}

/**
 * Classifies a typing edit as a single-character contiguous insert or delete
 * eligible to coalesce with an ongoing burst. Multi-character pastes, range
 * replacements, newline splits, and cursor jumps return null so they stay
 * separate undo steps.
 */
function classifyContiguousTyping(
  previous: EditorSnapshot,
  next: EditorSnapshot,
  beforeSelection?: EditorSelection,
): { direction: TypingDirection; continuesAtCaret: boolean } | null {
  const delta = next.value.length - previous.value.length;
  if (delta !== 1 && delta !== -1) return null;
  if (next.selectionStart !== next.selectionEnd) return null;

  const prevCollapsed = previous.selectionStart === previous.selectionEnd;
  const prevCaret = previous.selectionStart;

  if (delta === 1) {
    const insertPos = next.selectionStart - 1;
    if (insertPos < 0 || insertPos >= next.value.length) return null;
    if (next.value[insertPos] === '\n') return null;
    const isSingleCharInsert =
      next.value.slice(0, insertPos) === previous.value.slice(0, insertPos) &&
      next.value.slice(insertPos + 1) === previous.value.slice(insertPos);
    if (!isSingleCharInsert) return null;
    const beforeMatchesPrev =
      !beforeSelection ||
      (beforeSelection.selectionStart === prevCaret && beforeSelection.selectionEnd === prevCaret);
    const continuesAtCaret = prevCollapsed && beforeMatchesPrev && insertPos === prevCaret;
    return { direction: 'insert', continuesAtCaret };
  }

  // delta === -1: single-character backspace or forward delete.
  const deletePos = next.selectionStart;
  if (deletePos < 0 || deletePos >= previous.value.length) return null;
  if (previous.value[deletePos] === '\n') return null;
  const isSingleCharDelete =
    previous.value.slice(0, deletePos) === next.value.slice(0, deletePos) &&
    previous.value.slice(deletePos + 1) === next.value.slice(deletePos);
  if (!isSingleCharDelete) return null;
  const beforeMatchesPrev =
    !beforeSelection ||
    (beforeSelection.selectionStart === prevCaret && beforeSelection.selectionEnd === prevCaret);
  const continuesAtCaret =
    prevCollapsed &&
    beforeMatchesPrev &&
    (deletePos === prevCaret - 1 || deletePos === prevCaret);
  return { direction: 'delete', continuesAtCaret };
}

/**
 * Records a text edit into the history stack.
 *
 * - Ignores no-op edits where text is unchanged.
 * - Coalesces rapid contiguous single-character typing bursts into one step.
 * - Keeps discrete edits (insert helpers, Tab/Shift+Tab, paste, newlines) as
 *   individual steps and stores `beforeSelection` on the prior entry so Undo
 *   restores the exact pre-edit cursor or selection.
 * - Truncates any undone future entries and enforces `maxEntries`.
 */
export function recordHistoryEdit(
  state: EditorHistoryState,
  snapshot: EditorSnapshot,
  options: RecordEditOptions = {},
): EditorHistoryState {
  const current = state.entries[state.index];
  const nextSnapshot = normalizeSnapshot(snapshot);
  if (nextSnapshot.value === current.value) {
    return state;
  }

  const kind = options.kind ?? 'discrete';
  const now = options.now ?? 0;
  const coalesceMs = options.coalesceMs ?? TYPING_COALESCE_MS;
  const maxEntries = Math.max(1, options.maxEntries ?? DEFAULT_MAX_HISTORY);

  if (kind === 'typing') {
    const typingInfo = classifyContiguousTyping(current, nextSnapshot, options.beforeSelection);
    const withinWindow =
      state.lastTypingAt !== null &&
      now >= state.lastTypingAt &&
      now - state.lastTypingAt <= coalesceMs;

    if (
      typingInfo &&
      typingInfo.continuesAtCaret &&
      withinWindow &&
      state.lastTypingDirection === typingInfo.direction &&
      state.index === state.entries.length - 1
    ) {
      const entries = state.entries.slice();
      entries[state.index] = nextSnapshot;
      return {
        entries,
        index: state.index,
        lastTypingAt: now,
        lastTypingDirection: typingInfo.direction,
      };
    }

    const base = state.entries.slice(0, state.index + 1);
    if (options.beforeSelection) {
      const clampedBefore = clampSelection(
        current.value,
        options.beforeSelection.selectionStart,
        options.beforeSelection.selectionEnd,
      );
      base[state.index] = {
        value: current.value,
        selectionStart: clampedBefore.selectionStart,
        selectionEnd: clampedBefore.selectionEnd,
      };
    }
    base.push(nextSnapshot);
    const trimmed = base.length > maxEntries ? base.slice(base.length - maxEntries) : base;

    const newlinePos = nextSnapshot.selectionStart - 1;
    const insertedNewline =
      nextSnapshot.value.length === current.value.length + 1 &&
      nextSnapshot.selectionStart === nextSnapshot.selectionEnd &&
      newlinePos >= 0 &&
      nextSnapshot.value[newlinePos] === '\n' &&
      nextSnapshot.value.slice(0, newlinePos) === current.value.slice(0, newlinePos) &&
      nextSnapshot.value.slice(newlinePos + 1) === current.value.slice(newlinePos);

    return {
      entries: trimmed,
      index: trimmed.length - 1,
      lastTypingAt: typingInfo || insertedNewline ? now : null,
      lastTypingDirection: typingInfo ? typingInfo.direction : insertedNewline ? 'insert' : null,
    };
  }

  // Discrete edit: always pushes a standalone entry and ends any typing burst.
  const base = state.entries.slice(0, state.index + 1);
  if (options.beforeSelection) {
    const clampedBefore = clampSelection(
      current.value,
      options.beforeSelection.selectionStart,
      options.beforeSelection.selectionEnd,
    );
    base[state.index] = {
      value: current.value,
      selectionStart: clampedBefore.selectionStart,
      selectionEnd: clampedBefore.selectionEnd,
    };
  }
  base.push(nextSnapshot);
  const trimmed = base.length > maxEntries ? base.slice(base.length - maxEntries) : base;
  return {
    entries: trimmed,
    index: trimmed.length - 1,
    lastTypingAt: null,
    lastTypingDirection: null,
  };
}

/** Steps backward one entry in the history stack without mutating the input state. */
export function undoEditorHistory(state: EditorHistoryState): HistoryStepResult {
  if (!canUndoHistory(state)) {
    return { state, snapshot: null };
  }
  const index = state.index - 1;
  return {
    state: {
      entries: state.entries,
      index,
      lastTypingAt: null,
      lastTypingDirection: null,
    },
    snapshot: state.entries[index],
  };
}

/** Steps forward one entry in the history stack without mutating the input state. */
export function redoEditorHistory(state: EditorHistoryState): HistoryStepResult {
  if (!canRedoHistory(state)) {
    return { state, snapshot: null };
  }
  const index = state.index + 1;
  return {
    state: {
      entries: state.entries,
      index,
      lastTypingAt: null,
      lastTypingDirection: null,
    },
    snapshot: state.entries[index],
  };
}

/**
 * Resolves standard Undo/Redo keyboard shortcuts:
 * - Ctrl/Cmd+Z -> 'undo'
 * - Ctrl/Cmd+Shift+Z or Ctrl/Cmd+Y -> 'redo'
 *
 * Uses `event.key` for Latin layouts (preserving QWERTZ/AZERTY) and falls back
 * to physical `event.code` when typing on non-Latin layouts such as Hebrew.
 */
export function resolveUndoShortcut(event: ShortcutKeyEventLike): UndoShortcutAction {
  if (event.altKey) return null;
  if (!event.ctrlKey && !event.metaKey) return null;

  const lowerKey = event.key.toLowerCase();
  let letter: 'z' | 'y' | null = null;
  if (lowerKey === 'z' || lowerKey === 'y') {
    letter = lowerKey;
  } else if (!/^[a-z]$/.test(lowerKey)) {
    if (event.code === 'KeyZ') letter = 'z';
    else if (event.code === 'KeyY') letter = 'y';
  }

  if (letter === 'z') {
    return event.shiftKey ? 'redo' : 'undo';
  }
  if (letter === 'y' && !event.shiftKey) {
    return 'redo';
  }
  return null;
}

/**
 * Returns true when an event target is an editable control other than the song
 * body textarea, so global undo/redo listeners do not hijack metadata inputs.
 */
export function isOtherEditableTarget(
  target: EditableTargetLike | null | undefined,
  editorElement: EditableTargetLike | null | undefined,
): boolean {
  if (!target || target === editorElement) return false;
  if (target.isContentEditable) return true;
  const tag = target.tagName?.toUpperCase();
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT';
}
