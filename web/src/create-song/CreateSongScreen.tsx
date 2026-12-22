/**
 * Monospace song creation screen with insert helpers, self-contained body
 * undo/redo history, local draft autosave, and live WYSIWYG preview rendered
 * with the shared reader components.
 */
import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type ChangeEvent,
  type CSSProperties,
  type KeyboardEvent,
} from 'react';
import { api, isDemo } from '../api';
import { ErrorMessage } from '../SharedUI';
import { SongLines } from '../song-page/SongLines';
import { DirectionArrow, SectionDirectionIndicator, SongInfoSection } from '../song-page/SongSectionParts';
import { formatSectionHeader, isInfoSection, sectionDirectionIndicator, songSectionClass } from '../song-page/sectionStyle';
import { uniqueSongChordEntries } from '../song-page/uniqueChords';
import { DEFAULT_READER_DISPLAY_PREFERENCES, type ReaderDisplayPreferences } from '../readerDisplayPreferences';
import type { SavedArtist, SectionDirection, Song } from '../types';
import { ArtistCombobox } from './ArtistCombobox';
import { SongCover } from '../SongCover';
import { StrummingPatterns } from '../song-page/StrummingPatterns';
import { prepareCoverImage } from './coverImage';
import { newStrummingPattern, StrummingPatternDialog, StrummingPatternList } from './StrummingEditor';
import {
  canRedoHistory,
  canUndoHistory,
  createEditorHistory,
  isOtherEditableTarget,
  recordHistoryEdit,
  redoEditorHistory,
  resolveUndoShortcut,
  undoEditorHistory,
  type EditorHistoryState,
  type EditorSelection,
} from './editorHistory';
import {
  applyTabKeyToEditor,
  buildCreateSongInput,
  buildDraftReaderSong,
  buildPersonalVersionSong,
  buildPreviewSong,
  CAPO_MAX,
  CAPO_MIN,
  clearCreateSongDraft,
  COMMON_CHORDS,
  CUSTOM_TUNING_OPTION,
  draftDirection,
  draftFromSong,
  draftsEqual,
  EMPTY_SONG_DRAFT,
  EXAMPLE_SONG_BODY,
  findTuningPreset,
  getSectionDirectionAtCursor,
  insertChordAtCursor,
  insertSectionAtCursor,
  insertTabBlockAtCursor,
  isAllowedCapoKey,
  isDraftEmpty,
  loadCreateSongDraft,
  MAJOR_KEY_OPTIONS,
  MINOR_KEY_OPTIONS,
  nextSectionDirection,
  normalizeCapoInput,
  relabelTabBlocksForTuning,
  resolveCustomKeyOption,
  saveCreateSongDraft,
  SECTION_PRESETS,
  toggleSectionDirectionAtCursor,
  TUNING_PRESETS,
  validateSongDraft,
  type DraftValidationErrors,
  type SongDraft,
  type TextEditResult,
} from './songEditorModel';
import '../song-page/song-page.css';
import '../song-page/hebrew-font.css';
import './create-song.css';

const useIsomorphicLayoutEffect = typeof window !== 'undefined' ? useLayoutEffect : useEffect;

type CreateSongScreenProps = {
  signedIn: boolean;
  displayPreferences?: ReaderDisplayPreferences;
  initialSong?: Song;
  /** When set, editing a published user-owned song in place (saves the song itself). */
  editingSong?: Song;
  /** When set, editing the user's personal version of this catalog song. */
  personalVersionOf?: Song;
  initialDraft?: SongDraft;
  initialSavedDraft?: SongDraft | null;
  savedArtists?: readonly SavedArtist[];
  librarySongs?: readonly Song[];
  onSongCreated: (song: Song) => void | Promise<void>;
  onDraftSaved?: (song: Song) => void | Promise<void>;
  onOpenInReader?: (song: Song, draft: SongDraft, savedDraft: SongDraft | null) => void;
  onSignIn?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
};

type ActivePanel = 'section' | 'chord' | null;

export function CreateSongScreen({
  signedIn,
  displayPreferences = DEFAULT_READER_DISPLAY_PREFERENCES,
  initialSong,
  editingSong,
  personalVersionOf,
  initialDraft: restoredEditorDraft,
  initialSavedDraft,
  savedArtists = [],
  librarySongs = [],
  onSongCreated,
  onDraftSaved,
  onOpenInReader,
  onSignIn,
  onDirtyChange,
}: CreateSongScreenProps) {
  const personalMode = Boolean(personalVersionOf);
  const editOwnSongMode = Boolean(editingSong && !personalMode);
  const isolatedEditMode = personalMode || editOwnSongMode;
  const initialDraft = useMemo(() => {
    if (personalVersionOf) {
      const { id: _id, ...rest } = draftFromSong(personalVersionOf);
      return rest as SongDraft;
    }
    if (editingSong) {
      return draftFromSong(editingSong);
    }
    return restoredEditorDraft ?? (initialSong ? draftFromSong(initialSong) : loadCreateSongDraft());
  }, [editingSong, initialSong, personalVersionOf, restoredEditorDraft]);
  const startingDraft = initialDraft ?? EMPTY_SONG_DRAFT;
  const startingSavedDraft = useMemo(
    () => (isolatedEditMode ? initialDraft : initialSavedDraft !== undefined ? initialSavedDraft : initialSong ? draftFromSong(initialSong) : null),
    [initialDraft, initialSavedDraft, initialSong, isolatedEditMode],
  );
  const startingBody = startingDraft.body;
  const [draft, setDraft] = useState<SongDraft>(() => startingDraft);
  const [debouncedDraft, setDebouncedDraft] = useState<SongDraft>(() => startingDraft);
  const [lastSavedDraft, setLastSavedDraft] = useState<SongDraft | null>(() => startingSavedDraft);
  const [customTuning, setCustomTuning] = useState<boolean>(
    () => Boolean(startingDraft.tuning.trim()) && findTuningPreset(startingDraft.tuning) === null,
  );
  const [restoredDraft, setRestoredDraft] = useState<boolean>(() => Boolean(!initialSong && !editingSong && !restoredEditorDraft && initialDraft));
  const [draftStatus, setDraftStatus] = useState<string>(() =>
    personalVersionOf ? 'Editing your version' : editOwnSongMode ? 'Editing song' : initialSong || startingDraft.id ? 'Editing draft' : restoredEditorDraft ? '' : initialDraft ? 'Draft restored' : '',
  );
  const [mobilePane, setMobilePane] = useState<'edit' | 'preview'>('edit');
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [customSection, setCustomSection] = useState('');
  const [insertSectionDirection, setInsertSectionDirection] = useState<SectionDirection | undefined>(undefined);
  const [customChord, setCustomChord] = useState('');
  const [showGuide, setShowGuide] = useState(false);
  const [errors, setErrors] = useState<DraftValidationErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [savingAction, setSavingAction] = useState<'draft' | 'publish' | null>(null);
  const [historyAvailability, setHistoryAvailability] = useState({ canUndo: false, canRedo: false });
  const [selectionTick, setSelectionTick] = useState(0);
  const [cursorStart, setCursorStart] = useState(startingBody.length);
  const [strummingDialogIndex, setStrummingDialogIndex] = useState<number | null>(null);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const savingRef = useRef(false);
  const handlePublishRef = useRef<() => Promise<void>>(async () => undefined);
  const lastSavedDraftRef = useRef<SongDraft | null>(startingSavedDraft);
  const historyRef = useRef<EditorHistoryState>(createEditorHistory(startingBody));
  const lastSelectionRef = useRef<EditorSelection>({
    selectionStart: startingBody.length,
    selectionEnd: startingBody.length,
  });
  const pendingSelectionRef = useRef<{ start: number; end: number; focus: boolean } | null>(null);
  const saving = savingAction !== null;
  const hasContent = !isDraftEmpty(draft) || Boolean(draft.id);
  const dirty = !isDraftEmpty(draft) && (!lastSavedDraft || !draftsEqual(draft, lastSavedDraft));
  const canSave = isDemo || signedIn;

  useEffect(() => {
    onDirtyChange?.(dirty);
    return () => onDirtyChange?.(false);
  }, [dirty, onDirtyChange]);

  useEffect(() => {
    if (!dirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = '';
    };
    window.addEventListener('beforeunload', onBeforeUnload);
    return () => window.removeEventListener('beforeunload', onBeforeUnload);
  }, [dirty]);

  // Debounce live preview updates while typing so longer charts stay responsive.
  useEffect(() => {
    const timer = window.setTimeout(() => setDebouncedDraft(draft), 160);
    return () => window.clearTimeout(timer);
  }, [draft]);

  // Autosave draft locally on changes and clear storage when emptied.
  const mountedRef = useRef(false);
  useEffect(() => {
    if (personalMode) return;
    if (editOwnSongMode) return;
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      saveCreateSongDraft(draft);
      if (lastSavedDraftRef.current && draftsEqual(draft, lastSavedDraftRef.current)) return;
      setRestoredDraft(false);
      setDraftStatus(isDraftEmpty(draft) ? '' : 'Draft saved locally');
    }, 250);
    return () => window.clearTimeout(timer);
  }, [draft, editOwnSongMode, personalMode]);

  useIsomorphicLayoutEffect(() => {
    const pending = pendingSelectionRef.current;
    const textarea = textareaRef.current;
    if (!pending || !textarea) return;
    pendingSelectionRef.current = null;
    const previousFocus = !pending.focus && document.activeElement instanceof HTMLElement
      ? document.activeElement
      : null;
    if (pending.focus && document.activeElement !== textarea) {
      textarea.focus();
    }
    textarea.setSelectionRange(pending.start, pending.end);
    if (previousFocus && document.activeElement !== previousFocus) {
      previousFocus.focus();
    }
    lastSelectionRef.current = {
      selectionStart: pending.start,
      selectionEnd: pending.end,
    };
  }, [draft.body, selectionTick]);

  const syncHistoryFlags = useCallback((state: EditorHistoryState) => {
    setHistoryAvailability({
      canUndo: canUndoHistory(state),
      canRedo: canRedoHistory(state),
    });
  }, []);

  const resetBodyHistory = useCallback((value: string) => {
    const fresh = createEditorHistory(value);
    historyRef.current = fresh;
    setHistoryAvailability({ canUndo: false, canRedo: false });
    lastSelectionRef.current = { selectionStart: value.length, selectionEnd: value.length };
    pendingSelectionRef.current = null;
    setCursorStart(value.length);
  }, []);

  const scheduleSelectionRestore = useCallback((start: number, end: number, focus: boolean) => {
    pendingSelectionRef.current = { start, end, focus };
    setCursorStart(start);
    setSelectionTick((tick) => tick + 1);
  }, []);

  const clearBodyErrors = useCallback(() => {
    setSaveError(undefined);
    setErrors((current) => {
      if (!current.body) return current;
      const next = { ...current };
      delete next.body;
      return next;
    });
  }, []);

  const recordTextareaSelection = (target: HTMLTextAreaElement) => {
    const start = target.selectionStart ?? 0;
    lastSelectionRef.current = {
      selectionStart: start,
      selectionEnd: target.selectionEnd ?? start,
    };
    setCursorStart(start);
  };

  const updateField = <K extends keyof SongDraft>(field: K, value: SongDraft[K]) => {
    setDraft((current) => ({ ...current, [field]: value }));
    setSaveError(undefined);
    const key: keyof SongDraft = field;
    if (key === 'title' || key === 'body' || key === 'bpm' || key === 'capo') {
      setErrors((current) => {
        if (!current[key]) return current;
        const next = { ...current };
        delete next[key];
        return next;
      });
    }
  };

  const handleCoverChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    try {
      updateField('coverImage', await prepareCoverImage(file));
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'Could not use that cover image.');
    }
  };

  const handleBodyChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    const target = event.currentTarget;
    const nextValue = target.value;
    const selectionStart = target.selectionStart ?? nextValue.length;
    const selectionEnd = target.selectionEnd ?? selectionStart;
    const nextHistory = recordHistoryEdit(
      historyRef.current,
      { value: nextValue, selectionStart, selectionEnd },
      {
        kind: 'typing',
        now: Date.now(),
        beforeSelection: lastSelectionRef.current,
      },
    );
    historyRef.current = nextHistory;
    syncHistoryFlags(nextHistory);
    lastSelectionRef.current = { selectionStart, selectionEnd };
    setCursorStart(selectionStart);
    updateField('body', nextValue);
  };

  const applyBodyEdit = useCallback(
    (
      transform: (value: string, start: number, end: number) => TextEditResult,
      options?: { focus?: boolean },
    ) => {
      const focus = options?.focus ?? true;
      const textarea = textareaRef.current;
      const currentValue = historyRef.current.entries[historyRef.current.index].value;
      const start = textarea?.selectionStart ?? lastSelectionRef.current.selectionStart;
      const end = textarea?.selectionEnd ?? lastSelectionRef.current.selectionEnd;
      const next = transform(currentValue, start, end);
      if (next.value === currentValue) {
        if (focus) {
          scheduleSelectionRestore(next.selectionStart, next.selectionEnd, true);
        }
        return;
      }
      const nextHistory = recordHistoryEdit(
        historyRef.current,
        {
          value: next.value,
          selectionStart: next.selectionStart,
          selectionEnd: next.selectionEnd,
        },
        {
          kind: 'discrete',
          beforeSelection: { selectionStart: start, selectionEnd: end },
        },
      );
      historyRef.current = nextHistory;
      syncHistoryFlags(nextHistory);
      setDraft((current) => ({ ...current, body: next.value }));
      clearBodyErrors();
      scheduleSelectionRestore(next.selectionStart, next.selectionEnd, focus);
    },
    [clearBodyErrors, scheduleSelectionRestore, syncHistoryFlags],
  );

  const handleUndo = useCallback(() => {
    const { state, snapshot } = undoEditorHistory(historyRef.current);
    if (!snapshot) return;
    historyRef.current = state;
    syncHistoryFlags(state);
    setDraft((current) => ({ ...current, body: snapshot.value }));
    clearBodyErrors();
    scheduleSelectionRestore(snapshot.selectionStart, snapshot.selectionEnd, true);
  }, [clearBodyErrors, scheduleSelectionRestore, syncHistoryFlags]);

  const handleRedo = useCallback(() => {
    const { state, snapshot } = redoEditorHistory(historyRef.current);
    if (!snapshot) return;
    historyRef.current = state;
    syncHistoryFlags(state);
    setDraft((current) => ({ ...current, body: snapshot.value }));
    clearBodyErrors();
    scheduleSelectionRestore(snapshot.selectionStart, snapshot.selectionEnd, true);
  }, [clearBodyErrors, scheduleSelectionRestore, syncHistoryFlags]);

  const handleSaveDraft = useCallback(async () => {
    if (isolatedEditMode) {
      await handlePublishRef.current();
      return;
    }
    if (savingRef.current) return;
    const nextErrors = validateSongDraft(draft, 'draft');
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setMobilePane('edit');
      return;
    }
    if (!canSave) {
      saveCreateSongDraft(draft);
      lastSavedDraftRef.current = draft;
      setLastSavedDraft(draft);
      setRestoredDraft(false);
      setDraftStatus('Draft saved on this device');
      setSaveError(undefined);
      onDirtyChange?.(false);
      return;
    }
    savingRef.current = true;
    setSavingAction('draft');
    setSaveError(undefined);
    try {
      const payload = buildCreateSongInput(draft, 'draft');
      const saved = draft.id
        ? await api.updateSong(draft.id, payload)
        : await api.createSong(payload);
      const syncedDraft: SongDraft = { ...draft, id: saved.id };
      lastSavedDraftRef.current = syncedDraft;
      setDraft(syncedDraft);
      setDebouncedDraft(syncedDraft);
      setLastSavedDraft(syncedDraft);
      saveCreateSongDraft(syncedDraft);
      setRestoredDraft(false);
      setDraftStatus(isDemo ? 'Draft saved locally' : 'Draft saved');
      onDirtyChange?.(false);
      await onDraftSaved?.(saved);
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'Could not save your draft. Your changes stay saved on this device.');
    } finally {
      savingRef.current = false;
      setSavingAction(null);
    }
  }, [canSave, draft, isolatedEditMode, onDirtyChange, onDraftSaved]);

  const handlePublish = useCallback(async () => {
    if (savingRef.current) return;
    if (!canSave) {
      setSaveError(personalMode
        ? 'Sign in to save your version of this song.'
        : editOwnSongMode
          ? 'Sign in to save changes to this song.'
          : 'Sign in to save songs to your library. Your draft stays saved locally on this device.');
      return;
    }
    const nextErrors = validateSongDraft(draft, 'published');
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setMobilePane('edit');
      return;
    }
    savingRef.current = true;
    setSavingAction('publish');
    setSaveError(undefined);
    try {
      if (personalVersionOf) {
        const saved = await api.savePersonalSong(
          personalVersionOf.id,
          buildPersonalVersionSong(personalVersionOf, draft),
        );
        lastSavedDraftRef.current = draft;
        setLastSavedDraft(draft);
        onDirtyChange?.(false);
        await onSongCreated(saved);
        return;
      }
      if (editingSong) {
        const payload = buildCreateSongInput(draft, 'published');
        const updated = await api.updateSong(editingSong.id, payload);
        lastSavedDraftRef.current = draft;
        setLastSavedDraft(draft);
        onDirtyChange?.(false);
        await onSongCreated(updated);
        return;
      }
      const payload = buildCreateSongInput(draft, 'published');
      const created = draft.id
        ? await api.updateSong(draft.id, payload)
        : await api.createSong(payload);
      clearCreateSongDraft();
      resetBodyHistory(EMPTY_SONG_DRAFT.body);
      lastSavedDraftRef.current = null;
      setDraft(EMPTY_SONG_DRAFT);
      setDebouncedDraft(EMPTY_SONG_DRAFT);
      setLastSavedDraft(null);
      setCustomTuning(false);
      setDraftStatus('');
      setRestoredDraft(false);
      onDirtyChange?.(false);
      await onSongCreated(created);
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : personalMode ? 'Could not save your version. Your edits are still here.' : editOwnSongMode ? 'Could not save your changes. Your edits are still here.' : 'Could not save your song. Your draft is still here.');
    } finally {
      savingRef.current = false;
      setSavingAction(null);
    }
  }, [canSave, draft, editOwnSongMode, editingSong, onDirtyChange, onSongCreated, personalMode, personalVersionOf, resetBodyHistory]);

  handlePublishRef.current = handlePublish;

  // Intercept browser Edit-menu and OS undo/redo events on the controlled textarea.
  useEffect(() => {
    const textarea = textareaRef.current;
    if (!textarea) return;
    const onBeforeInput = (event: Event) => {
      const inputType = (event as InputEvent).inputType;
      if (inputType === 'historyUndo') {
        event.preventDefault();
        handleUndo();
      } else if (inputType === 'historyRedo') {
        event.preventDefault();
        handleRedo();
      }
    };
    textarea.addEventListener('beforeinput', onBeforeInput);
    return () => textarea.removeEventListener('beforeinput', onBeforeInput);
  }, [handleRedo, handleUndo]);

  // Keyboard shortcuts: Ctrl/Cmd+S saves draft; Ctrl/Cmd+Z and Ctrl/Cmd+Y / Shift+Z undo/redo body.
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSaveDraft();
        return;
      }
      if (event.defaultPrevented) return;
      const shortcut = resolveUndoShortcut(event);
      if (!shortcut) return;
      const target = event.target as HTMLElement | null;
      if (target === textareaRef.current || isOtherEditableTarget(target, textareaRef.current)) return;
      if (shortcut === 'undo' && canUndoHistory(historyRef.current)) {
        event.preventDefault();
        handleUndo();
      } else if (shortcut === 'redo' && canRedoHistory(historyRef.current)) {
        event.preventDefault();
        handleRedo();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleRedo, handleSaveDraft, handleUndo]);

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    recordTextareaSelection(event.currentTarget);
    const shortcut = resolveUndoShortcut(event);
    if (shortcut) {
      event.preventDefault();
      if (shortcut === 'undo') handleUndo();
      else handleRedo();
      return;
    }
    if (event.key === 'Tab') {
      event.preventDefault();
      const shiftKey = event.shiftKey;
      applyBodyEdit((value, start, end) => applyTabKeyToEditor(value, start, end, shiftKey));
      return;
    }
    if (event.key === 'Escape') {
      event.currentTarget.blur();
    }
  };

  const syncGutterScroll = () => {
    if (gutterRef.current && textareaRef.current) {
      gutterRef.current.scrollTop = textareaRef.current.scrollTop;
    }
  };

  const handleClearDraft = () => {
    if (dirty && !window.confirm('Clear this draft?')) return;
    clearCreateSongDraft();
    resetBodyHistory(EMPTY_SONG_DRAFT.body);
    lastSavedDraftRef.current = null;
    setDraft(EMPTY_SONG_DRAFT);
    setDebouncedDraft(EMPTY_SONG_DRAFT);
    setLastSavedDraft(null);
    setCustomTuning(false);
    setErrors({});
    setSaveError(undefined);
    setDraftStatus('');
    setRestoredDraft(false);
  };

  const handleInsertSection = (name: string) => {
    applyBodyEdit((value, start, end) =>
      insertSectionAtCursor(
        value,
        start,
        end,
        name,
        insertSectionDirection ? { direction: insertSectionDirection } : {},
      ),
    );
    setCustomSection('');
    setActivePanel(null);
  };

  const editorDirection = useMemo(() => draftDirection(draft), [draft]);

  const handleToggleSectionDirection = () => {
    applyBodyEdit((value, start, end) =>
      toggleSectionDirectionAtCursor(value, start, end, editorDirection),
    );
  };

  const handleInsertChord = (chord: string) => {
    const clean = chord.trim();
    if (!clean) return;
    applyBodyEdit((value, start, end) =>
      insertChordAtCursor(value, start, end, clean, { rtl: editorDirection === 'rtl' }),
    );
    setCustomChord('');
  };

  const handleInsertTab = () => {
    applyBodyEdit((value, start, end) => insertTabBlockAtCursor(value, start, end, draft.tuning));
    setActivePanel(null);
  };

  const handleTuningChange = (nextTuning: string) => {
    updateField('tuning', nextTuning);
    applyBodyEdit(
      (value, start, end) => relabelTabBlocksForTuning(value, start, end, nextTuning),
      { focus: false },
    );
  };

  const handleLoadExample = () => {
    if (draft.body.trim() && !window.confirm('Replace the current song body with the format example?')) return;
    const textarea = textareaRef.current;
    const beforeStart = textarea?.selectionStart ?? lastSelectionRef.current.selectionStart;
    const beforeEnd = textarea?.selectionEnd ?? lastSelectionRef.current.selectionEnd;
    const nextHistory = recordHistoryEdit(
      historyRef.current,
      {
        value: EXAMPLE_SONG_BODY,
        selectionStart: EXAMPLE_SONG_BODY.length,
        selectionEnd: EXAMPLE_SONG_BODY.length,
      },
      {
        kind: 'discrete',
        beforeSelection: { selectionStart: beforeStart, selectionEnd: beforeEnd },
      },
    );
    historyRef.current = nextHistory;
    syncHistoryFlags(nextHistory);
    setDraft((current) => ({
      ...current,
      title: current.title.trim() ? current.title : 'Campfire Sketch',
      artist: current.artist.trim() ? current.artist : 'Original',
      tonality: current.tonality.trim() ? current.tonality : 'Am',
      body: EXAMPLE_SONG_BODY,
    }));
    setErrors({});
    setSaveError(undefined);
    setShowGuide(false);
    scheduleSelectionRestore(EXAMPLE_SONG_BODY.length, EXAMPLE_SONG_BODY.length, false);
  };

  const handleOpenInReader = useCallback(() => {
    if (!onOpenInReader || savingRef.current) return;
    saveCreateSongDraft(draft);
    const readerSong = buildDraftReaderSong(draft, initialSong);
    onOpenInReader(readerSong, draft, lastSavedDraftRef.current);
  }, [draft, initialSong, onOpenInReader]);

  const keySelectValue = draft.tonality.trim() ? draft.tonality : '';
  const customKeyOption = resolveCustomKeyOption(draft.tonality);
  const tuningSelectValue = customTuning
    ? CUSTOM_TUNING_OPTION
    : (findTuningPreset(draft.tuning) ?? 'Standard');

  const previewSong = useMemo(() => buildPreviewSong(debouncedDraft), [debouncedDraft]);
  const previewDirection = useMemo(() => draftDirection(debouncedDraft), [debouncedDraft]);
  const activeSection = useMemo(
    () => getSectionDirectionAtCursor(draft.body, cursorStart),
    [draft.body, cursorStart],
  );
  const nextToolbarDirection = nextSectionDirection(activeSection.direction, editorDirection);
  const toolbarArrowDirection: SectionDirection =
    activeSection.direction ?? (editorDirection === 'rtl' ? 'ltr' : 'rtl');
  const toolbarDirectionLabel = activeSection.sectionName
    ? activeSection.direction === 'ltr'
      ? `Section chord direction for ${activeSection.sectionName}: left to right`
      : activeSection.direction === 'rtl'
        ? `Section chord direction for ${activeSection.sectionName}: right to left`
        : `Cycle chord direction for ${activeSection.sectionName}`
    : 'Cycle chord direction for current section';
  const toolbarDirectionTitle =
    nextToolbarDirection === 'ltr'
      ? 'Set section chords left to right ([Section ->])'
      : nextToolbarDirection === 'rtl'
        ? 'Set section chords right to left ([Section <-])'
        : 'Reset section to song chord direction ([Section])';
  const previewFont = previewDirection === 'rtl' ? 'cousine' : 'roboto-mono';
  const previewChords = useMemo(() => uniqueSongChordEntries(previewSong, 0), [previewSong]);
  const lineCount = useMemo(() => Math.max(12, draft.body.split('\n').length), [draft.body]);
  const lineNumbers = useMemo(() => Array.from({ length: lineCount }, (_, index) => index + 1), [lineCount]);

  return (
    <div className="create-song-page">
      <div className="create-song-header">
        <div className="create-song-heading">
          <h1>{personalMode ? 'Edit my version' : editOwnSongMode ? 'Edit song' : draft.id ? 'Edit draft' : 'Create song'}</h1>
          {draftStatus && (
            <span className={`create-draft-status${restoredDraft ? ' is-restored' : ''}`} role="status">
              {draftStatus}
            </span>
          )}
        </div>
        <div className="create-song-header-actions">
          {hasContent && !isolatedEditMode && (
            <button type="button" className="create-action-secondary" onClick={handleClearDraft} disabled={saving}>
              Clear
            </button>
          )}
          {onOpenInReader && !isolatedEditMode && (
            <button
              type="button"
              className="create-action-secondary create-reader-button"
              onClick={handleOpenInReader}
              disabled={saving || isDraftEmpty(draft)}
              title="View song in full reader"
            >
              Open in reader
            </button>
          )}
          {!isolatedEditMode && (<button
            type="button"
            className="create-action-secondary create-draft-button"
            onClick={() => void handleSaveDraft()}
            disabled={saving}
            title="Save draft (Ctrl+S)"
          >
            {savingAction === 'draft' ? 'Saving draft...' : 'Save draft'}
          </button>)}
          <button
            type="button"
            className="primary create-save-button"
            onClick={() => void handlePublish()}
            disabled={saving || !canSave}
          >
            {savingAction === 'publish'
              ? 'Saving...'
              : canSave
                ? (personalMode ? 'Save my version' : editOwnSongMode ? 'Save song' : 'Save to library')
                : 'Sign in to save'}
          </button>
        </div>
      </div>

      {isDemo && (
        <p className="create-mode-banner" role="status">
          Demo mode · Drafts and songs are saved only in this browser.
        </p>
      )}
      {!isDemo && !signedIn && (
        <div className="create-mode-banner is-auth-notice" role="status">
          <span>Sign in to sync drafts and save songs to your library. Drafts stay saved on this device.</span>
          {onSignIn && (
            <button type="button" className="create-inline-link" onClick={onSignIn}>
              Sign in
            </button>
          )}
        </div>
      )}

      {saveError && <ErrorMessage message={saveError} />}

      <section className="create-meta-grid" aria-label="Song details">
        <div className="create-field create-field-title">
          <label htmlFor="create-song-title">Title *</label>
          <input
            id="create-song-title"
            type="text"
            dir="auto"
            value={draft.title}
            maxLength={200}
            placeholder="Song title"
            aria-invalid={Boolean(errors.title)}
            aria-describedby={errors.title ? 'create-title-error' : undefined}
            onChange={(event) => updateField('title', event.target.value)}
          />
          {errors.title && <small id="create-title-error" className="create-field-error" role="alert">{errors.title}</small>}
        </div>

        <div className="create-field create-field-artist">
          <label htmlFor="create-song-artist">Artist</label>
          <ArtistCombobox
            id="create-song-artist"
            value={draft.artist}
            onChange={(value) => updateField('artist', value)}
            savedArtists={savedArtists}
            librarySongs={librarySongs}
            canSearchCatalog={canSave}
          />
        </div>

        <div className="create-meta-optional">
          <div className="create-field create-field-compact">
            <label htmlFor="create-song-key">Key</label>
            <select
              id="create-song-key"
              value={keySelectValue}
              onChange={(event) => updateField('tonality', event.target.value)}
            >
              <option value="">None</option>
              {customKeyOption && (
                <option value={customKeyOption}>{customKeyOption.trim()}</option>
              )}
              <optgroup label="Major">
                {MAJOR_KEY_OPTIONS.map((keyName) => (
                  <option key={keyName} value={keyName}>{keyName}</option>
                ))}
              </optgroup>
              <optgroup label="Minor">
                {MINOR_KEY_OPTIONS.map((keyName) => (
                  <option key={keyName} value={keyName}>{keyName}</option>
                ))}
              </optgroup>
            </select>
          </div>

          <div className="create-field create-field-compact">
            <label htmlFor="create-song-capo">Capo</label>
            <input
              id="create-song-capo"
              type="number"
              inputMode="numeric"
              min={CAPO_MIN}
              max={CAPO_MAX}
              step={1}
              value={draft.capo}
              placeholder="0"
              aria-invalid={Boolean(errors.capo)}
              aria-describedby={errors.capo ? 'create-capo-error' : undefined}
              onKeyDown={(event) => {
                if (!isAllowedCapoKey(event.key, event)) {
                  event.preventDefault();
                }
              }}
              onChange={(event) => {
                if (event.currentTarget.validity?.badInput) return;
                updateField('capo', normalizeCapoInput(event.target.value, draft.capo));
              }}
            />
            {errors.capo && <small id="create-capo-error" className="create-field-error" role="alert">{errors.capo}</small>}
          </div>

          <div className="create-field create-field-compact">
            <label htmlFor="create-song-bpm">BPM</label>
            <input
              id="create-song-bpm"
              type="number"
              inputMode="numeric"
              min={30}
              max={300}
              value={draft.bpm}
              placeholder="120"
              aria-invalid={Boolean(errors.bpm)}
              aria-describedby={errors.bpm ? 'create-bpm-error' : undefined}
              onChange={(event) => updateField('bpm', event.target.value)}
            />
            {errors.bpm && <small id="create-bpm-error" className="create-field-error" role="alert">{errors.bpm}</small>}
          </div>

          <div className={`create-field create-field-tuning${customTuning ? ' has-custom-tuning' : ''}`}>
            <label htmlFor="create-song-tuning">Tuning</label>
            <select
              id="create-song-tuning"
              value={tuningSelectValue}
              onChange={(event) => {
                const next = event.target.value;
                if (next === CUSTOM_TUNING_OPTION) {
                  setCustomTuning(true);
                  if (findTuningPreset(draft.tuning) !== null) {
                    updateField('tuning', '');
                  }
                } else {
                  setCustomTuning(false);
                  handleTuningChange(next);
                }
              }}
            >
              {TUNING_PRESETS.map((preset) => (
                <option key={preset.value} value={preset.value}>{preset.label}</option>
              ))}
              <option value={CUSTOM_TUNING_OPTION}>Custom...</option>
            </select>
            {customTuning && (
              <input
                id="create-song-tuning-custom"
                className="create-custom-tuning-input"
                type="text"
                aria-label="Custom tuning notes"
                value={draft.tuning}
                maxLength={60}
                placeholder="e.g. C G C G C e"
                onChange={(event) => handleTuningChange(event.target.value)}
              />
            )}
          </div>
        </div>

        {!personalMode && (
          <div className="create-field create-cover-field">
            <label htmlFor="create-song-cover">Cover image</label>
            <div className="create-cover-row">
              <SongCover title={draft.title || 'Untitled song'} artist={draft.artist} url={draft.coverImage} />
              <div className="create-cover-actions">
                <label className="create-tool-btn create-cover-upload" htmlFor="create-song-cover">
                  {draft.coverImage ? 'Replace cover' : 'Upload cover'}
                </label>
                <input
                  id="create-song-cover"
                  type="file"
                  accept="image/*"
                  className="create-cover-input"
                  onChange={(event) => void handleCoverChange(event)}
                />
                {draft.coverImage && (
                  <button type="button" className="create-tool-btn" onClick={() => updateField('coverImage', undefined)}>
                    Remove
                  </button>
                )}
              </div>
            </div>
          </div>
        )}
      </section>

      <div className="create-mobile-tabs" role="tablist" aria-label="Editor view">
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'edit'}
          className={mobilePane === 'edit' ? 'is-active' : ''}
          onClick={() => setMobilePane('edit')}
        >
          Edit
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mobilePane === 'preview'}
          className={mobilePane === 'preview' ? 'is-active' : ''}
          onClick={() => setMobilePane('preview')}
        >
          Preview
        </button>
      </div>

      <div className={`create-workspace is-mobile-${mobilePane}`}>
        <section className="create-editor-pane" aria-label="Song editor">
          <div className="create-toolbar" role="toolbar" aria-label="Editor tools">
            <button
              type="button"
              className={`create-tool-btn${activePanel === 'section' ? ' is-open' : ''}`}
              aria-expanded={activePanel === 'section'}
              onClick={() => setActivePanel((current) => (current === 'section' ? null : 'section'))}
            >
              + Section
            </button>
            <button
              type="button"
              className={`create-tool-btn${activePanel === 'chord' ? ' is-open' : ''}`}
              aria-expanded={activePanel === 'chord'}
              onClick={() => setActivePanel((current) => (current === 'chord' ? null : 'chord'))}
            >
              + Chord
            </button>
            <button type="button" className="create-tool-btn" onClick={handleInsertTab}>
              + Tab
            </button>
            <button
              type="button"
              className="create-tool-btn create-strumming-btn"
              onClick={() => {
                const patterns = draft.strummings ?? [];
                updateField('strummings', [...patterns, newStrummingPattern()]);
                setStrummingDialogIndex(patterns.length);
              }}
            >
              + Strumming pattern
            </button>
            <button
              type="button"
              className={`create-tool-btn create-ltr-btn${activeSection.direction ? ' is-open' : ''}`}
              aria-pressed={Boolean(activeSection.direction)}
              aria-label={toolbarDirectionLabel}
              title={toolbarDirectionTitle}
              disabled={!activeSection.hasSection}
              onClick={handleToggleSectionDirection}
            >
              <DirectionArrow direction={toolbarArrowDirection} />
              <span>Chords</span>
            </button>
            <button
              type="button"
              className="create-tool-btn"
              aria-label="Undo"
              title="Undo (Ctrl+Z)"
              disabled={!historyAvailability.canUndo}
              onClick={handleUndo}
            >
              Undo
            </button>
            <button
              type="button"
              className="create-tool-btn"
              aria-label="Redo"
              title="Redo (Ctrl+Y)"
              disabled={!historyAvailability.canRedo}
              onClick={handleRedo}
            >
              Redo
            </button>
            <button
              type="button"
              className={`create-tool-btn create-guide-toggle${showGuide ? ' is-open' : ''}`}
              aria-expanded={showGuide}
              onClick={() => setShowGuide((current) => !current)}
            >
              ? Guide
            </button>
          </div>

          <StrummingPatternList
            patterns={draft.strummings ?? []}
            songBpm={Number(draft.bpm) || 120}
            onEdit={setStrummingDialogIndex}
            onRemove={(index) =>
              updateField('strummings', (draft.strummings ?? []).filter((_, i) => i !== index))
            }
          />

          {activePanel === 'section' && (
            <div className="create-insert-panel" role="group" aria-label="Insert section">
              <div className="create-chip-row">
                {SECTION_PRESETS.map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    className="create-chip"
                    onClick={() => handleInsertSection(preset)}
                  >
                    {formatSectionHeader(preset, insertSectionDirection)}
                  </button>
                ))}
              </div>
              <div className="create-direction-options" role="group" aria-label="Section chord direction">
                <button
                  type="button"
                  className={`create-direction-option${insertSectionDirection === undefined ? ' is-active' : ''}`}
                  aria-pressed={insertSectionDirection === undefined}
                  onClick={() => setInsertSectionDirection(undefined)}
                >
                  Default
                </button>
                <button
                  type="button"
                  className={`create-direction-option${insertSectionDirection === 'ltr' ? ' is-active' : ''}`}
                  aria-pressed={insertSectionDirection === 'ltr'}
                  aria-label="Read chords left to right ([Section ->])"
                  title="Insert [Section ->] for left-to-right chords"
                  onClick={() => setInsertSectionDirection('ltr')}
                >
                  <DirectionArrow direction="ltr" />
                  <span>Chords (-&gt;)</span>
                </button>
                <button
                  type="button"
                  className={`create-direction-option${insertSectionDirection === 'rtl' ? ' is-active' : ''}`}
                  aria-pressed={insertSectionDirection === 'rtl'}
                  aria-label="Read chords right to left ([Section <-])"
                  title="Insert [Section <-] for right-to-left chords"
                  onClick={() => setInsertSectionDirection('rtl')}
                >
                  <DirectionArrow direction="rtl" />
                  <span>Chords (&lt;-)</span>
                </button>
              </div>
              <form
                className="create-inline-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (customSection.trim()) handleInsertSection(customSection);
                }}
              >
                <input
                  type="text"
                  dir="auto"
                  aria-label="Custom section name"
                  placeholder="Custom section..."
                  maxLength={80}
                  value={customSection}
                  onChange={(event) => setCustomSection(event.target.value)}
                />
                <button type="submit" disabled={!customSection.trim()}>Insert</button>
              </form>
            </div>
          )}

          {activePanel === 'chord' && (
            <div className="create-insert-panel" role="group" aria-label="Insert chord">
              <div className="create-chip-row">
                {COMMON_CHORDS.map((chord) => (
                  <button
                    key={chord}
                    type="button"
                    className="create-chip is-chord"
                    onClick={() => handleInsertChord(chord)}
                  >
                    {chord}
                  </button>
                ))}
              </div>
              <form
                className="create-inline-form"
                onSubmit={(event) => {
                  event.preventDefault();
                  if (customChord.trim()) handleInsertChord(customChord);
                }}
              >
                <input
                  type="text"
                  aria-label="Custom chord name"
                  placeholder="Custom chord (e.g. F#m7)..."
                  maxLength={24}
                  value={customChord}
                  onChange={(event) => setCustomChord(event.target.value)}
                />
                <button type="submit" disabled={!customChord.trim()}>Insert</button>
              </form>
            </div>
          )}

          {showGuide && (
            <div className="create-guide-panel" aria-label="Formatting guide">
              <div className="create-guide-head">
                <strong>Format cheat sheet</strong>
                <button type="button" className="create-inline-link" onClick={handleLoadExample}>
                  Load example
                </button>
              </div>
              <div className="create-guide-examples">
                <div>
                  <span>Chords over lyrics</span>
                  <pre>{`[Verse]\nAm       G\nQuiet strings before the rain`}</pre>
                </div>
                <div>
                  <span>Guitar tablature</span>
                  <pre>{`e|---0---3---|\nB|---1---0---|\nG|---2---0---|\nD|---2---0---|\nA|---0---2---|\nE|-------3---| (x2)`}</pre>
                </div>
              </div>
              <small>Pasted ChordPro-style [C] chords are also accepted and converted to aligned chord rows.</small>
              <small>Add -&gt; or &lt;- inside a section header (e.g. [Intro -&gt;], [פתיחה -&gt;], or [Bridge &lt;-]) to mark left-to-right or right-to-left chord direction; the arrow appears when it differs from the song direction.</small>
              <small>Tab inserts 2 spaces · Shift+Tab unindents · Ctrl/Cmd+Z undo · Ctrl/Cmd+Y redo · Ctrl/Cmd+S saves draft</small>
            </div>
          )}

          <div
            className={`create-editor-frame${editorDirection === 'rtl' ? ' is-rtl' : ''}${errors.body ? ' has-error' : ''}`}
            dir={editorDirection}
          >
            <div className="create-editor-gutter" ref={gutterRef} aria-hidden="true" dir="ltr">
              {lineNumbers.map((lineNumber) => (
                <span key={lineNumber}>{lineNumber}</span>
              ))}
            </div>
            <textarea
              ref={textareaRef}
              id="create-song-body"
              className="create-editor-textarea"
              dir={editorDirection}
              aria-label="Song chords, lyrics, and tabs"
              aria-invalid={Boolean(errors.body)}
              aria-describedby={errors.body ? 'create-body-error' : 'create-editor-hint'}
              placeholder={`[Verse]\nAm          G\nWrite chords on the line above lyrics\nF           C        G\nUse + Section, + Chord, or + Tab to build faster`}
              value={draft.body}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
              onScroll={syncGutterScroll}
              onSelect={(event) => recordTextareaSelection(event.currentTarget)}
              onKeyDown={handleTextareaKeyDown}
              onChange={handleBodyChange}
            />
          </div>
          {errors.body ? (
            <small id="create-body-error" className="create-field-error" role="alert">{errors.body}</small>
          ) : (
            <small id="create-editor-hint" className="create-editor-hint">
              Monospace alignment preserved · Tab inserts spaces · Ctrl/Cmd+Z undo · Ctrl/Cmd+S saves draft
            </small>
          )}
        </section>

        <section className="create-preview-pane" aria-label="Live song preview">
          <div className="create-preview-header" dir={previewDirection}>
            <SongCover title={previewSong.title} artist={previewSong.artist} url={previewSong.album_cover_url} />
            <div className="create-preview-identity">
              <span className="create-preview-eyebrow" dir="ltr">LIVE PREVIEW</span>
              <h2>{previewSong.title}</h2>
              <small>{previewSong.artist}</small>
            </div>
            <div className="create-preview-badges" dir="ltr">
              {previewSong.tonality && <span className="meta-badge">{previewSong.tonality}</span>}
              {previewSong.capo ? <span className="meta-badge">Capo {previewSong.capo}</span> : null}
              {previewSong.bpm ? <span className="meta-badge">{previewSong.bpm} BPM</span> : null}
              {previewSong.tuning && <span className="meta-badge">{previewSong.tuning}</span>}
            </div>
          </div>

          {previewChords.length > 0 && (
            <div className="create-preview-chords" aria-label="Detected chords">
              <span>CHORDS</span>
              <div>
                {previewChords.map((entry) => (
                  <span key={entry.name} className="create-preview-chord-pill">{entry.name}</span>
                ))}
              </div>
            </div>
          )}

          <div className="create-preview-surface">
            {previewSong.sections && previewSong.sections.length > 0 ? (
              <div
                className={`sheet hebrew-font-${previewFont} song-font-${previewFont}`}
                dir={previewDirection}
                style={
                  {
                    '--lyrics-font-size': `${displayPreferences.lyrics}px`,
                    '--chord-font-size': `${displayPreferences.chords}px`,
                    '--chord-lyric-gap': `${displayPreferences.chordGap}px`,
                    '--line-gap': `${displayPreferences.lineGap}px`,
                    '--heading-gap': `${displayPreferences.headingGap}px`,
                    '--section-end-gap': `${displayPreferences.sectionEnd}px`,
                    '--heading-font-size': `${displayPreferences.heading}px`,
                    '--heading-font-family': previewDirection === 'rtl' ? "'Assistant', Arial, sans-serif" : 'var(--font-mono)',
                  } as CSSProperties
                }
              >
                {previewSong.sections.map((section, index) => {
                  const info = isInfoSection(section, index, previewSong.sections!);
                  const label = section.name.trim();
                  const linesNode = (
                    <SongLines
                      lines={section.lines}
                      steps={0}
                      choose={() => undefined}
                      rtl={previewDirection === 'rtl'}
                      songFont={previewFont}
                      sourceFont={previewFont}
                      lyricSize={displayPreferences.lyrics}
                      chordSize={displayPreferences.chords}
                      tuning={previewSong.tuning}
                    />
                  );
                  if (info) {
                    return (
                      <SongInfoSection key={`${section.name}-${index}`}>
                        {linesNode}
                      </SongInfoSection>
                    );
                  }
                  const directionIndicator = sectionDirectionIndicator(section, previewDirection);
                  return (
                    <section
                      key={`${section.name}-${index}`}
                      className={songSectionClass(section.name)}
                    >
                      {label && (
                        <h3 className="song-section-label">
                          <span>{section.name}</span>
                          {directionIndicator && (
                            <SectionDirectionIndicator direction={directionIndicator} />
                          )}
                        </h3>
                      )}
                      {linesNode}
                    </section>
                  );
                })}
              </div>
            ) : (
              <div className="create-preview-empty">
                <p>Your formatted song sheet will appear here as you type.</p>
                <small>Try + Section, + Chord, or + Tab to start quickly.</small>
              </div>
            )}
          </div>
          {(previewSong.strummings?.length ?? 0) > 0 && (
            <StrummingPatterns strummings={previewSong.strummings} songBpm={previewSong.bpm} songKey="create-preview" />
          )}
        </section>
      </div>
      {strummingDialogIndex !== null && (draft.strummings ?? [])[strummingDialogIndex] && (
        <StrummingPatternDialog
          pattern={(draft.strummings ?? [])[strummingDialogIndex]}
          songBpm={Number(draft.bpm) || 120}
          onChange={(next) =>
            updateField(
              'strummings',
              (draft.strummings ?? []).map((pattern, i) => (i === strummingDialogIndex ? next : pattern)),
            )
          }
          onRemove={() => {
            updateField(
              'strummings',
              (draft.strummings ?? []).filter((_, i) => i !== strummingDialogIndex),
            );
            setStrummingDialogIndex(null);
          }}
          onClose={() => setStrummingDialogIndex(null)}
        />
      )}
    </div>
  );
}
