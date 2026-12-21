/**
 * Monospace song creation screen with insert helpers, local draft autosave,
 * and live WYSIWYG preview rendered with the shared reader components.
 */
import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent } from 'react';
import { api, isDemo } from '../api';
import { ErrorMessage } from '../SharedUI';
import { SongLines } from '../song-page/SongLines';
import { songSectionClass } from '../song-page/sectionStyle';
import { songDirection } from '../song-page/songPageUtils';
import { uniqueSongChordEntries } from '../song-page/uniqueChords';
import { DEFAULT_READER_DISPLAY_PREFERENCES, type ReaderDisplayPreferences } from '../readerDisplayPreferences';
import type { Song } from '../types';
import {
  applyTabKeyToEditor,
  buildCreateSongInput,
  buildPreviewSong,
  clearCreateSongDraft,
  COMMON_CHORDS,
  EMPTY_SONG_DRAFT,
  EXAMPLE_SONG_BODY,
  insertChordAtCursor,
  insertSectionAtCursor,
  insertTabBlockAtCursor,
  isDraftEmpty,
  KEY_OPTIONS,
  loadCreateSongDraft,
  saveCreateSongDraft,
  SECTION_PRESETS,
  TUNING_OPTIONS,
  validateSongDraft,
  type ChordInsertMode,
  type DraftValidationErrors,
  type SongDraft,
  type TextEditResult,
} from './songEditorModel';
import '../song-page/song-page.css';
import '../song-page/hebrew-font.css';
import './create-song.css';

type CreateSongScreenProps = {
  signedIn: boolean;
  displayPreferences?: ReaderDisplayPreferences;
  onSongCreated: (song: Song) => void | Promise<void>;
  onSignIn?: () => void;
  onDirtyChange?: (dirty: boolean) => void;
};

type ActivePanel = 'section' | 'chord' | null;

export function CreateSongScreen({
  signedIn,
  displayPreferences = DEFAULT_READER_DISPLAY_PREFERENCES,
  onSongCreated,
  onSignIn,
  onDirtyChange,
}: CreateSongScreenProps) {
  const initialDraft = useMemo(() => loadCreateSongDraft(), []);
  const [draft, setDraft] = useState<SongDraft>(() => initialDraft ?? EMPTY_SONG_DRAFT);
  const [debouncedDraft, setDebouncedDraft] = useState<SongDraft>(() => initialDraft ?? EMPTY_SONG_DRAFT);
  const [restoredDraft, setRestoredDraft] = useState<boolean>(() => Boolean(initialDraft));
  const [draftStatus, setDraftStatus] = useState<string>(() => (initialDraft ? 'Draft restored' : ''));
  const [mobilePane, setMobilePane] = useState<'edit' | 'preview'>('edit');
  const [activePanel, setActivePanel] = useState<ActivePanel>(null);
  const [customSection, setCustomSection] = useState('');
  const [customChord, setCustomChord] = useState('');
  const [chordMode, setChordMode] = useState<ChordInsertMode>('above');
  const [showGuide, setShowGuide] = useState(false);
  const [errors, setErrors] = useState<DraftValidationErrors>({});
  const [saveError, setSaveError] = useState<string>();
  const [saving, setSaving] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const gutterRef = useRef<HTMLDivElement>(null);
  const savingRef = useRef(false);
  const dirty = !isDraftEmpty(draft);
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
    if (!mountedRef.current) {
      mountedRef.current = true;
      return;
    }
    const timer = window.setTimeout(() => {
      saveCreateSongDraft(draft);
      setRestoredDraft(false);
      setDraftStatus(isDraftEmpty(draft) ? '' : 'Draft saved locally');
    }, 250);
    return () => window.clearTimeout(timer);
  }, [draft]);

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

  const applyBodyEdit = useCallback((transform: (value: string, start: number, end: number) => TextEditResult) => {
    const textarea = textareaRef.current;
    const start = textarea?.selectionStart ?? draft.body.length;
    const end = textarea?.selectionEnd ?? draft.body.length;
    const next = transform(draft.body, start, end);
    setDraft((current) => ({ ...current, body: next.value }));
    setSaveError(undefined);
    setErrors((current) => (current.body ? { ...current, body: undefined } : current));
    requestAnimationFrame(() => {
      const target = textareaRef.current;
      if (!target) return;
      target.focus();
      target.setSelectionRange(next.selectionStart, next.selectionEnd);
    });
  }, [draft.body]);

  const handleSave = useCallback(async () => {
    if (savingRef.current) return;
    if (!canSave) {
      setSaveError('Sign in to save songs to your library. Your draft is saved locally on this device.');
      return;
    }
    const nextErrors = validateSongDraft(draft);
    setErrors(nextErrors);
    if (Object.keys(nextErrors).length > 0) {
      setMobilePane('edit');
      return;
    }
    savingRef.current = true;
    setSaving(true);
    setSaveError(undefined);
    try {
      const payload = buildCreateSongInput(draft);
      const created = await api.createSong(payload);
      clearCreateSongDraft();
      setDraft(EMPTY_SONG_DRAFT);
      setDebouncedDraft(EMPTY_SONG_DRAFT);
      setDraftStatus('');
      setRestoredDraft(false);
      onDirtyChange?.(false);
      await onSongCreated(created);
    } catch (cause) {
      setSaveError(cause instanceof Error ? cause.message : 'Could not save your song. Your draft is still here.');
    } finally {
      savingRef.current = false;
      setSaving(false);
    }
  }, [canSave, draft, onDirtyChange, onSongCreated]);

  // Keyboard shortcut: Ctrl/Cmd+S saves the song.
  useEffect(() => {
    const onKeyDown = (event: globalThis.KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') {
        event.preventDefault();
        void handleSave();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleSave]);

  const handleTextareaKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === 'Tab') {
      event.preventDefault();
      const target = event.currentTarget;
      const next = applyTabKeyToEditor(target.value, target.selectionStart, target.selectionEnd, event.shiftKey);
      setDraft((current) => ({ ...current, body: next.value }));
      requestAnimationFrame(() => {
        if (!textareaRef.current) return;
        textareaRef.current.setSelectionRange(next.selectionStart, next.selectionEnd);
      });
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
    setDraft(EMPTY_SONG_DRAFT);
    setDebouncedDraft(EMPTY_SONG_DRAFT);
    setErrors({});
    setSaveError(undefined);
    setDraftStatus('');
    setRestoredDraft(false);
  };

  const handleInsertSection = (name: string) => {
    applyBodyEdit((value, start, end) => insertSectionAtCursor(value, start, end, name));
    setCustomSection('');
    setActivePanel(null);
  };

  const handleInsertChord = (chord: string) => {
    const clean = chord.trim();
    if (!clean) return;
    applyBodyEdit((value, start, end) => insertChordAtCursor(value, start, end, clean, chordMode));
    setCustomChord('');
  };

  const handleInsertTab = () => {
    applyBodyEdit((value, start, end) => insertTabBlockAtCursor(value, start, end));
    setActivePanel(null);
  };

  const handleLoadExample = () => {
    if (draft.body.trim() && !window.confirm('Replace the current song body with the format example?')) return;
    setDraft((current) => ({
      ...current,
      title: current.title.trim() ? current.title : 'Campfire Sketch',
      artist: current.artist.trim() ? current.artist : 'Original',
      tonality: current.tonality.trim() ? current.tonality : 'Am',
      body: EXAMPLE_SONG_BODY,
    }));
    setErrors({});
    setShowGuide(false);
  };

  const previewSong = useMemo(() => buildPreviewSong(debouncedDraft), [debouncedDraft]);
  const previewDirection = songDirection(previewSong);
  const previewFont = previewDirection === 'rtl' ? 'cousine' : 'roboto-mono';
  const previewChords = useMemo(() => uniqueSongChordEntries(previewSong, 0), [previewSong]);
  const lineCount = useMemo(() => Math.max(12, draft.body.split('\n').length), [draft.body]);
  const lineNumbers = useMemo(() => Array.from({ length: lineCount }, (_, index) => index + 1), [lineCount]);

  return (
    <div className="create-song-page">
      <div className="create-song-header">
        <div className="create-song-heading">
          <h1>Create song</h1>
          {draftStatus && (
            <span className={`create-draft-status${restoredDraft ? ' is-restored' : ''}`} role="status">
              {draftStatus}
            </span>
          )}
        </div>
        <div className="create-song-header-actions">
          {dirty && (
            <button type="button" className="create-action-secondary" onClick={handleClearDraft} disabled={saving}>
              Clear
            </button>
          )}
          <button
            type="button"
            className="primary create-save-button"
            onClick={() => void handleSave()}
            disabled={saving || !canSave}
            title="Save song (Ctrl+S)"
          >
            {saving ? 'Saving...' : canSave ? 'Save song' : 'Sign in to save'}
          </button>
        </div>
      </div>

      {isDemo && (
        <p className="create-mode-banner" role="status">
          Demo mode · Created songs are saved only in this browser.
        </p>
      )}
      {!isDemo && !signedIn && (
        <div className="create-mode-banner is-auth-notice" role="status">
          <span>Sign in to save songs to your library. Your draft stays saved on this device.</span>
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
          <input
            id="create-song-artist"
            type="text"
            value={draft.artist}
            maxLength={200}
            placeholder="Artist (optional)"
            onChange={(event) => updateField('artist', event.target.value)}
          />
        </div>

        <div className="create-meta-optional">
          <div className="create-field create-field-compact">
            <label htmlFor="create-song-key">Key</label>
            <input
              id="create-song-key"
              type="text"
              list="create-song-key-list"
              value={draft.tonality}
              maxLength={20}
              placeholder="Am"
              onChange={(event) => updateField('tonality', event.target.value)}
            />
            <datalist id="create-song-key-list">
              {KEY_OPTIONS.map((keyName) => <option key={keyName} value={keyName} />)}
            </datalist>
          </div>

          <div className="create-field create-field-compact">
            <label htmlFor="create-song-capo">Capo</label>
            <select
              id="create-song-capo"
              value={draft.capo}
              aria-invalid={Boolean(errors.capo)}
              onChange={(event) => updateField('capo', event.target.value)}
            >
              <option value="">None</option>
              {Array.from({ length: 12 }, (_, index) => index + 1).map((fret) => (
                <option key={fret} value={String(fret)}>{fret}</option>
              ))}
            </select>
            {errors.capo && <small className="create-field-error" role="alert">{errors.capo}</small>}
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

          <div className="create-field create-field-tuning">
            <label htmlFor="create-song-tuning">Tuning</label>
            <input
              id="create-song-tuning"
              type="text"
              list="create-song-tuning-list"
              value={draft.tuning}
              maxLength={60}
              placeholder="Standard"
              onChange={(event) => updateField('tuning', event.target.value)}
            />
            <datalist id="create-song-tuning-list">
              {TUNING_OPTIONS.map((tuningName) => <option key={tuningName} value={tuningName} />)}
            </datalist>
          </div>
        </div>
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
          <div className="create-toolbar" role="toolbar" aria-label="Insert helpers">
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
              className={`create-tool-btn create-guide-toggle${showGuide ? ' is-open' : ''}`}
              aria-expanded={showGuide}
              onClick={() => setShowGuide((current) => !current)}
            >
              ? Guide
            </button>
          </div>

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
                    [{preset}]
                  </button>
                ))}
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
              <div className="create-chord-mode">
                <span>Placement:</span>
                <button
                  type="button"
                  className={chordMode === 'above' ? 'is-active' : ''}
                  aria-pressed={chordMode === 'above'}
                  onClick={() => setChordMode('above')}
                >
                  Above line
                </button>
                <button
                  type="button"
                  className={chordMode === 'inline' ? 'is-active' : ''}
                  aria-pressed={chordMode === 'inline'}
                  onClick={() => setChordMode('inline')}
                >
                  Inline [C]
                </button>
              </div>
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
                  <span>Inline bracket chords</span>
                  <pre>{`We play [F]chords [C]inline [G]too`}</pre>
                </div>
                <div>
                  <span>Guitar tablature</span>
                  <pre>{`e|---0---3---|\nB|---1---0---|\nG|---2---0---|\nD|---2---0---|\nA|---0---2---|\nE|-------3---| (x2)`}</pre>
                </div>
              </div>
              <small>Tab inserts 2 spaces · Shift+Tab unindents · Esc leaves editor · Ctrl/Cmd+S saves</small>
            </div>
          )}

          <div className={`create-editor-frame${errors.body ? ' has-error' : ''}`}>
            <div className="create-editor-gutter" ref={gutterRef} aria-hidden="true">
              {lineNumbers.map((lineNumber) => (
                <span key={lineNumber}>{lineNumber}</span>
              ))}
            </div>
            <textarea
              ref={textareaRef}
              id="create-song-body"
              className="create-editor-textarea"
              aria-label="Song chords, lyrics, and tabs"
              aria-invalid={Boolean(errors.body)}
              aria-describedby={errors.body ? 'create-body-error' : 'create-editor-hint'}
              placeholder={`[Verse]\nAm          G\nWrite chords on the line above lyrics\nF           C        G\nOr use [C] inline brackets and + Tab`}
              value={draft.body}
              spellCheck={false}
              autoCapitalize="off"
              autoCorrect="off"
              wrap="off"
              onScroll={syncGutterScroll}
              onKeyDown={handleTextareaKeyDown}
              onChange={(event) => updateField('body', event.target.value)}
            />
          </div>
          {errors.body ? (
            <small id="create-body-error" className="create-field-error" role="alert">{errors.body}</small>
          ) : (
            <small id="create-editor-hint" className="create-editor-hint">
              Monospace alignment preserved · Tab inserts spaces · Ctrl/Cmd+S to save
            </small>
          )}
        </section>

        <section className="create-preview-pane" aria-label="Live song preview">
          <div className="create-preview-header">
            <div className="create-preview-identity">
              <span className="create-preview-eyebrow">LIVE PREVIEW</span>
              <h2>{previewSong.title}</h2>
              <small>{previewSong.artist}</small>
            </div>
            <div className="create-preview-badges">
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
                    '--heading-font-family': 'var(--font-mono)',
                  } as CSSProperties
                }
              >
                {previewSong.sections.map((section, index) => (
                  <section key={`${section.name}-${index}`} className={songSectionClass(section.name)}>
                    <h3 className="song-section-label">
                      <span>{section.name}</span>
                    </h3>
                    <SongLines
                      lines={section.lines}
                      steps={0}
                      choose={() => undefined}
                      rtl={previewDirection === 'rtl'}
                      songFont={previewFont}
                      sourceFont={previewFont}
                      lyricSize={displayPreferences.lyrics}
                      chordSize={displayPreferences.chords}
                    />
                  </section>
                ))}
              </div>
            ) : (
              <div className="create-preview-empty">
                <p>Your formatted song sheet will appear here as you type.</p>
                <small>Try + Section, + Chord, or + Tab to start quickly.</small>
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}
