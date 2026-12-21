import { describe, expect, it } from 'vitest';
import {
  canRedoHistory,
  canUndoHistory,
  createEditorHistory,
  DEFAULT_MAX_HISTORY,
  isOtherEditableTarget,
  recordHistoryEdit,
  redoEditorHistory,
  resolveUndoShortcut,
  TYPING_COALESCE_MS,
  undoEditorHistory,
} from './editorHistory';
import { applyTabKeyToEditor, insertChordAtCursor, insertSectionAtCursor } from './songEditorModel';

describe('editor undo/redo history stack', () => {
  it('starts clean with no undo or redo available and ignores no-op edits', () => {
    const initial = createEditorHistory('Am\nHello', 2, 2);
    expect(canUndoHistory(initial)).toBe(false);
    expect(canRedoHistory(initial)).toBe(false);
    expect(undoEditorHistory(initial)).toEqual({ state: initial, snapshot: null });
    expect(redoEditorHistory(initial)).toEqual({ state: initial, snapshot: null });

    const unchanged = recordHistoryEdit(
      initial,
      { value: 'Am\nHello', selectionStart: 8, selectionEnd: 8 },
      { kind: 'typing', now: 100 },
    );
    expect(unchanged).toBe(initial);
  });

  it('coalesces rapid contiguous typing and spacebar runs into a single undo step', () => {
    let history = createEditorHistory('', 0, 0);
    const typed = 'Am   G';
    let value = '';
    for (let index = 0; index < typed.length; index += 1) {
      const before = value.length;
      value += typed[index];
      history = recordHistoryEdit(
        history,
        { value, selectionStart: value.length, selectionEnd: value.length },
        {
          kind: 'typing',
          now: 1000 + index * 60,
          beforeSelection: { selectionStart: before, selectionEnd: before },
        },
      );
    }

    expect(history.entries).toHaveLength(2);
    expect(canUndoHistory(history)).toBe(true);
    expect(canRedoHistory(history)).toBe(false);

    const undone = undoEditorHistory(history);
    expect(undone.snapshot).toEqual({ value: '', selectionStart: 0, selectionEnd: 0 });
    expect(canUndoHistory(undone.state)).toBe(false);
    expect(canRedoHistory(undone.state)).toBe(true);

    const redone = redoEditorHistory(undone.state);
    expect(redone.snapshot).toEqual({ value: 'Am   G', selectionStart: 6, selectionEnd: 6 });
    expect(canRedoHistory(redone.state)).toBe(false);
  });

  it('splits typing steps on pauses, newlines, direction changes, cursor jumps, and pastes', () => {
    let history = createEditorHistory('', 0, 0);

    // First typing burst: "Am"
    history = recordHistoryEdit(history, { value: 'A', selectionStart: 1, selectionEnd: 1 }, { kind: 'typing', now: 100 });
    history = recordHistoryEdit(history, { value: 'Am', selectionStart: 2, selectionEnd: 2 }, { kind: 'typing', now: 150 });
    expect(history.entries).toHaveLength(2);

    // Pause longer than TYPING_COALESCE_MS starts a new step.
    history = recordHistoryEdit(
      history,
      { value: 'Am ', selectionStart: 3, selectionEnd: 3 },
      { kind: 'typing', now: 150 + TYPING_COALESCE_MS + 10 },
    );
    history = recordHistoryEdit(
      history,
      { value: 'Am G', selectionStart: 4, selectionEnd: 4 },
      { kind: 'typing', now: 150 + TYPING_COALESCE_MS + 60 },
    );
    expect(history.entries).toHaveLength(3);

    // Pressing Enter starts a new line step, and subsequent typing coalesces onto that line.
    const tLine = 150 + TYPING_COALESCE_MS + 120;
    history = recordHistoryEdit(history, { value: 'Am G\n', selectionStart: 5, selectionEnd: 5 }, { kind: 'typing', now: tLine });
    history = recordHistoryEdit(history, { value: 'Am G\nH', selectionStart: 6, selectionEnd: 6 }, { kind: 'typing', now: tLine + 40 });
    history = recordHistoryEdit(history, { value: 'Am G\nHi', selectionStart: 7, selectionEnd: 7 }, { kind: 'typing', now: tLine + 80 });
    expect(history.entries).toHaveLength(4);
    expect(history.entries[3].value).toBe('Am G\nHi');

    // Switching from insert to backspace starts a separate delete burst.
    history = recordHistoryEdit(history, { value: 'Am G\nH', selectionStart: 6, selectionEnd: 6 }, { kind: 'typing', now: tLine + 120 });
    history = recordHistoryEdit(history, { value: 'Am G\n', selectionStart: 5, selectionEnd: 5 }, { kind: 'typing', now: tLine + 160 });
    expect(history.entries).toHaveLength(5);
    expect(history.entries[4].value).toBe('Am G\n');

    // Moving cursor to index 0 and typing starts a separate step with pre-edit cursor saved.
    history = recordHistoryEdit(
      history,
      { value: 'CAm G\n', selectionStart: 1, selectionEnd: 1 },
      { kind: 'typing', now: tLine + 200, beforeSelection: { selectionStart: 0, selectionEnd: 0 } },
    );
    expect(history.entries).toHaveLength(6);
    expect(history.entries[4]).toEqual({ value: 'Am G\n', selectionStart: 0, selectionEnd: 0 });

    // Multi-character paste is its own step and does not merge with subsequent typing.
    history = recordHistoryEdit(
      history,
      { value: 'CAm G\nHello world', selectionStart: 17, selectionEnd: 17 },
      { kind: 'typing', now: tLine + 240, beforeSelection: { selectionStart: 6, selectionEnd: 6 } },
    );
    history = recordHistoryEdit(
      history,
      { value: 'CAm G\nHello world!', selectionStart: 18, selectionEnd: 18 },
      { kind: 'typing', now: tLine + 280, beforeSelection: { selectionStart: 17, selectionEnd: 17 } },
    );
    expect(history.entries).toHaveLength(8);
  });

  it('records insert helpers and Tab edits as discrete single undo steps with selection restoration', () => {
    let history = createEditorHistory('Quiet night above', 6, 6);

    // Insert chord above column 6.
    const withChord = insertChordAtCursor('Quiet night above', 6, 6, 'Am');
    history = recordHistoryEdit(history, withChord, {
      kind: 'discrete',
      beforeSelection: { selectionStart: 6, selectionEnd: 6 },
    });

    // Insert section at start.
    const withSection = insertSectionAtCursor(withChord.value, 0, 0, 'Verse');
    history = recordHistoryEdit(history, withSection, {
      kind: 'discrete',
      beforeSelection: { selectionStart: 0, selectionEnd: 0 },
    });

    // Apply Tab indentation on the whole body.
    const withTab = applyTabKeyToEditor(withSection.value, 0, withSection.value.length, false);
    history = recordHistoryEdit(history, withTab, {
      kind: 'discrete',
      beforeSelection: { selectionStart: 0, selectionEnd: withSection.value.length },
    });

    // Immediately typing after a discrete edit must NOT coalesce into the Tab edit.
    history = recordHistoryEdit(
      history,
      { value: `${withTab.value}!`, selectionStart: withTab.value.length + 1, selectionEnd: withTab.value.length + 1 },
      { kind: 'typing', now: 500 },
    );
    expect(history.entries).toHaveLength(5);

    const undoTyping = undoEditorHistory(history);
    expect(undoTyping.snapshot?.value).toBe(withTab.value);

    const undoTab = undoEditorHistory(undoTyping.state);
    expect(undoTab.snapshot).toEqual({
      value: withSection.value,
      selectionStart: 0,
      selectionEnd: withSection.value.length,
    });

    const undoSection = undoEditorHistory(undoTab.state);
    expect(undoSection.snapshot).toEqual({
      value: withChord.value,
      selectionStart: 0,
      selectionEnd: 0,
    });

    const undoChord = undoEditorHistory(undoSection.state);
    expect(undoChord.snapshot).toEqual({
      value: 'Quiet night above',
      selectionStart: 6,
      selectionEnd: 6,
    });

    // Redo steps cleanly forward again.
    const redoChord = redoEditorHistory(undoChord.state);
    expect(redoChord.snapshot?.value).toBe(withChord.value);
  });

  it('clears the redo stack when a new edit happens after undo', () => {
    let history = createEditorHistory('one', 3, 3);
    history = recordHistoryEdit(history, { value: 'two', selectionStart: 3, selectionEnd: 3 }, { kind: 'discrete' });
    history = recordHistoryEdit(history, { value: 'three', selectionStart: 5, selectionEnd: 5 }, { kind: 'discrete' });

    const undone = undoEditorHistory(history);
    expect(canRedoHistory(undone.state)).toBe(true);

    const branched = recordHistoryEdit(
      undone.state,
      { value: 'branch', selectionStart: 6, selectionEnd: 6 },
      { kind: 'discrete' },
    );
    expect(canRedoHistory(branched)).toBe(false);
    expect(branched.entries.map((entry) => entry.value)).toEqual(['one', 'two', 'branch']);
  });

  it('caps history length at DEFAULT_MAX_HISTORY (100) and custom caps by evicting oldest entries', () => {
    let history = createEditorHistory('v0', 2, 2);
    for (let step = 1; step <= DEFAULT_MAX_HISTORY + 25; step += 1) {
      const value = `v${step}`;
      history = recordHistoryEdit(
        history,
        { value, selectionStart: value.length, selectionEnd: value.length },
        { kind: 'discrete' },
      );
    }
    expect(DEFAULT_MAX_HISTORY).toBe(100);
    expect(history.entries).toHaveLength(100);
    expect(history.index).toBe(99);
    expect(history.entries[0].value).toBe('v26');
    expect(history.entries[99].value).toBe('v125');

    let small = createEditorHistory('0', 1, 1);
    for (let step = 1; step <= 5; step += 1) {
      small = recordHistoryEdit(
        small,
        { value: String(step), selectionStart: 1, selectionEnd: 1 },
        { kind: 'discrete', maxEntries: 3 },
      );
    }
    expect(small.entries.map((entry) => entry.value)).toEqual(['3', '4', '5']);
    expect(small.index).toBe(2);
  });

  it('clamps out-of-bounds selections safely', () => {
    const history = createEditorHistory('abc', -5, 99);
    expect(history.entries[0]).toEqual({ value: 'abc', selectionStart: 0, selectionEnd: 3 });
  });
});

describe('editor undo/redo keyboard shortcuts', () => {
  const base = { key: '', ctrlKey: false, metaKey: false, shiftKey: false, altKey: false };

  it('resolves Ctrl/Cmd+Z as undo and Ctrl/Cmd+Y or Ctrl/Cmd+Shift+Z as redo', () => {
    expect(resolveUndoShortcut({ ...base, key: 'z', ctrlKey: true })).toBe('undo');
    expect(resolveUndoShortcut({ ...base, key: 'z', metaKey: true })).toBe('undo');
    expect(resolveUndoShortcut({ ...base, key: 'Z', ctrlKey: true })).toBe('undo'); // Caps Lock
    expect(resolveUndoShortcut({ ...base, key: 'Z', ctrlKey: true, shiftKey: true })).toBe('redo');
    expect(resolveUndoShortcut({ ...base, key: 'z', metaKey: true, shiftKey: true })).toBe('redo');
    expect(resolveUndoShortcut({ ...base, key: 'y', ctrlKey: true })).toBe('redo');
    expect(resolveUndoShortcut({ ...base, key: 'y', metaKey: true })).toBe('redo');
    expect(resolveUndoShortcut({ ...base, key: 'Y', ctrlKey: true })).toBe('redo');
  });

  it('supports physical KeyZ/KeyY fallback for non-Latin layouts such as Hebrew', () => {
    expect(resolveUndoShortcut({ ...base, key: 'ז', code: 'KeyZ', ctrlKey: true })).toBe('undo');
    expect(resolveUndoShortcut({ ...base, key: 'ז', code: 'KeyZ', ctrlKey: true, shiftKey: true })).toBe('redo');
    expect(resolveUndoShortcut({ ...base, key: 'ט', code: 'KeyY', ctrlKey: true })).toBe('redo');
    // Latin layouts honor event.key rather than physical code (e.g. QWERTZ).
    expect(resolveUndoShortcut({ ...base, key: 'y', code: 'KeyZ', ctrlKey: true })).toBe('redo');
    expect(resolveUndoShortcut({ ...base, key: 'z', code: 'KeyY', ctrlKey: true })).toBe('undo');
  });

  it('ignores non-shortcut keys, AltGr combinations, and Ctrl+Shift+Y', () => {
    expect(resolveUndoShortcut({ ...base, key: 'z' })).toBeNull();
    expect(resolveUndoShortcut({ ...base, key: 'y' })).toBeNull();
    expect(resolveUndoShortcut({ ...base, key: 'z', ctrlKey: true, altKey: true })).toBeNull();
    expect(resolveUndoShortcut({ ...base, key: 'y', ctrlKey: true, shiftKey: true })).toBeNull();
    expect(resolveUndoShortcut({ ...base, key: 's', ctrlKey: true })).toBeNull();
  });

  it('distinguishes other editable controls from the body textarea and toolbar buttons', () => {
    const bodyTextarea = { tagName: 'TEXTAREA' };
    expect(isOtherEditableTarget(bodyTextarea, bodyTextarea)).toBe(false);
    expect(isOtherEditableTarget({ tagName: 'BUTTON' }, bodyTextarea)).toBe(false);
    expect(isOtherEditableTarget({ tagName: 'BODY' }, bodyTextarea)).toBe(false);
    expect(isOtherEditableTarget(null, bodyTextarea)).toBe(false);

    expect(isOtherEditableTarget({ tagName: 'INPUT' }, bodyTextarea)).toBe(true);
    expect(isOtherEditableTarget({ tagName: 'SELECT' }, bodyTextarea)).toBe(true);
    expect(isOtherEditableTarget({ tagName: 'TEXTAREA' }, bodyTextarea)).toBe(true);
    expect(isOtherEditableTarget({ tagName: 'DIV', isContentEditable: true }, bodyTextarea)).toBe(true);
  });
});
