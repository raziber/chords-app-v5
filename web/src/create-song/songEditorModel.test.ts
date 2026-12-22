import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { api } from '../api';
import { LibraryScreen } from '../LibraryScreen';
import { DEFAULT_READER_DISPLAY_PREFERENCES } from '../readerDisplayPreferences';
import { SongPage } from '../song-page/SongPage';
import { editableSongText, sectionsFromPersonalText } from '../song-page/songPageUtils';
import { resolveTabStaffLabels } from '../song-page/TabStaff';
import { emptyQueue } from '../songQueue';
import type { Song } from '../types';
import { CreateSongScreen } from './CreateSongScreen';
import { createEditorHistory, recordHistoryEdit, undoEditorHistory } from './editorHistory';
import {
  applyTabKeyToEditor,
  buildCreateSongInput,
  buildDraftReaderSong,
  buildPersonalVersionSong,
  buildPreviewSong,
  buildTabBlockTemplate,
  CAPO_MAX,
  CAPO_MIN,
  clearCreateSongDraft,
  CREATE_SONG_DRAFT_KEY,
  CUSTOM_TUNING_OPTION,
  DRAFT_PREVIEW_SONG_ID,
  draftDirection,
  draftFromSong,
  editorBodyFromSong,
  draftsEqual,
  EMPTY_SONG_DRAFT,
  EXAMPLE_SONG_BODY,
  findTuningPreset,
  getSectionDirectionAtCursor,
  insertChordAtCursor,
  insertSectionAtCursor,
  insertTabBlockAtCursor,
  isAllowedCapoKey,
  isChordToken,
  isDraftEmpty,
  KEY_OPTIONS,
  loadCreateSongDraft,
  MAJOR_KEY_OPTIONS,
  MINOR_KEY_OPTIONS,
  nextSectionDirection,
  normalizeCapoInput,
  parseInlineChordLine,
  parseSongEditorBody,
  prepareSavedDraftForReader,
  relabelTabBlocksForTuning,
  resolveCustomKeyOption,
  saveCreateSongDraft,
  SIX_STRING_TAB_TEMPLATE,
  toggleSectionDirectionAtCursor,
  TUNING_PRESETS,
  validateSongDraft,
  type SongDraft,
} from './songEditorModel';

const createScreenSource: string = readFileSync(new URL('./CreateSongScreen.tsx', import.meta.url), 'utf8');
const createCssSource: string = readFileSync(new URL('./create-song.css', import.meta.url), 'utf8');
const libraryScreenSource: string = readFileSync(new URL('../LibraryScreen.tsx', import.meta.url), 'utf8');
const songPageSource: string = readFileSync(new URL('../song-page/SongPage.tsx', import.meta.url), 'utf8');
const emberCssSource: string = readFileSync(new URL('../ember.css', import.meta.url), 'utf8');
const mainSource: string = readFileSync(new URL('../main.tsx', import.meta.url), 'utf8');

function renderSongPageMarkup(
  song: Song,
  options?: { draftMode?: 'preview' | 'draft'; onEditDraft?: () => void },
): string {
  return renderToStaticMarkup(
    createElement(SongPage, {
      song,
      originalSong: song,
      library: { playlists: [], items: [], songs: [] },
      songFont: 'roboto-mono',
      headingFont: 'roboto-mono',
      displayPreferences: DEFAULT_READER_DISPLAY_PREFERENCES,
      queue: emptyQueue(),
      onBack: () => undefined,
      onSong: () => undefined,
      onArtist: () => undefined,
      onAddToQueue: () => undefined,
      onQueueMove: () => undefined,
      onQueueHistory: () => undefined,
      onQueueRemove: () => undefined,
      onQueueReorder: () => undefined,
      onQueueClear: () => undefined,
      onRefresh: () => undefined,
      onError: () => undefined,
      onSavePersonal: async () => undefined,
      onRestoreOriginal: async () => undefined,
      onSubmitCorrection: async () => undefined,
      draftMode: options?.draftMode,
      onEditDraft: options?.onEditDraft,
    }),
  );
}

function memoryStorage() {
  const map = new Map<string, string>();
  return {
    map,
    getItem: (key: string) => map.get(key) ?? null,
    setItem: (key: string, value: string) => { map.set(key, value); },
    removeItem: (key: string) => { map.delete(key); },
  };
}

describe('song editor parser and preview conversion', () => {
  it('recognizes standard and extended chord symbols while rejecting ordinary words', () => {
    for (const token of [
      'C', 'Am', 'F#m7', 'Bbmaj7', 'Dsus4', 'G/B', 'Cadd9', 'Em7b5', 'A7#9', 'C#m7/G#', 'N.C.',
      'F#m7-5', 'F#m7b5', 'F#m7♭5', 'F#ø7', 'F#ø', 'Cdim7', 'Co7', 'C°7', 'Caug', 'C+', 'G7#5', 'CmMaj7',
    ]) {
      expect(isChordToken(token)).toBe(true);
    }
    for (const word of ['Verse', 'Chorus', 'Bridge', 'Hello', 'Amen', 'Dad', 'Bad', 'Cab', 'Do', 'Go', 'AM', 'FM', 'A-5']) {
      expect(isChordToken(word)).toBe(false);
    }
  });

  it('recognizes half-diminished and variant chords in chord rows and inline brackets without misclassifying lyrics', () => {
    const sections = parseSongEditorBody([
      '[Verse]',
      'F#m7-5   F#ø7   B7#5   Em',
      'Do you go before the dawn',
      'Play [F#ø]slowly then [C°7]rise to [CmMaj7]home',
      '[F#m7-5]',
      'Final line',
    ].join('\n'));

    expect(sections).toHaveLength(1);
    expect(sections[0].name).toBe('Verse');
    expect(sections[0].lines).toEqual([
      {
        type: 'chords',
        chords: [
          { chord: 'F#m7-5', position: 0 },
          { chord: 'F#ø7', position: 9 },
          { chord: 'B7#5', position: 16 },
          { chord: 'Em', position: 23 },
        ],
      },
      { type: 'lyrics', text: 'Do you go before the dawn' },
      {
        type: 'chords',
        chords: [
          { chord: 'F#ø', position: 5 },
          { chord: 'C°7', position: 17 },
          { chord: 'CmMaj7', position: 25 },
        ],
      },
      { type: 'lyrics', text: 'Play slowly then rise to home' },
      { type: 'chords', chords: [{ chord: 'F#m7-5', position: 0 }] },
      { type: 'lyrics', text: 'Final line' },
    ]);
  });

  it('parses chord-over-lyrics lines with exact column positions and section headers', () => {
    const sections = parseSongEditorBody([
      '[Verse 1]',
      'Am          G',
      'Quiet night above the street',
      '',
      '[Chorus]',
      'F     C      G',
      'Hold onto the melody',
    ].join('\n'));

    expect(sections).toHaveLength(2);
    expect(sections[0].name).toBe('Verse 1');
    expect(sections[0].lines[0]).toEqual({
      type: 'chords',
      chords: [{ chord: 'Am', position: 0 }, { chord: 'G', position: 12 }],
    });
    expect(sections[0].lines[1]).toEqual({ type: 'lyrics', text: 'Quiet night above the street' });
    expect(sections[1].name).toBe('Chorus');
    expect(sections[1].lines[0].chords?.map((entry) => entry.chord)).toEqual(['F', 'C', 'G']);
  });

  it('converts inline bracket chords into aligned chord-over-lyrics rows', () => {
    const parsed = parseInlineChordLine('When I [C]find myself in [G]times of [Am]trouble');
    expect(parsed).toEqual({
      chords: [
        { chord: 'C', position: 7 },
        { chord: 'G', position: 22 },
        { chord: 'Am', position: 31 },
      ],
      lyrics: 'When I find myself in times of trouble',
    });

    // Non-chord brackets remain plain text.
    expect(parseInlineChordLine('Speak softly [spoken]')).toBeNull();

    const sections = parseSongEditorBody('[Chorus]\n[F]  [C]  [G]\nSing [Am]out loud');
    expect(sections[0].lines).toEqual([
      { type: 'chords', chords: [{ chord: 'F', position: 0 }, { chord: 'C', position: 2 }, { chord: 'G', position: 4 }] },
      { type: 'chords', chords: [{ chord: 'Am', position: 5 }] },
      { type: 'lyrics', text: 'Sing out loud' },
    ]);
  });

  it('parses 6-string ASCII tablature blocks into structured reader staves', () => {
    const sections = parseSongEditorBody([
      '[Intro]',
      'e|---0---3---|',
      'B|---1---0---|',
      'G|---0---0---|',
      'D|---2---0---|',
      'A|---3---2---|',
      'E|-------3---|',
      '(x2)',
    ].join('\n'));

    expect(sections).toHaveLength(1);
    expect(sections[0].lines).toHaveLength(1);
    expect(sections[0].lines[0].type).toBe('tab');
    expect(sections[0].lines[0].staff?.labels).toEqual(['e', 'B', 'G', 'D', 'A', 'E']);
    expect(sections[0].lines[0].repeat).toBe('x2');
  });

  it('builds preview and save payloads with metadata, script font, and inferred song type', () => {
    const draft: SongDraft = {
      title: '  Midnight Sketch  ',
      artist: '',
      tonality: 'Am',
      capo: '2',
      bpm: '96',
      tuning: 'Drop D',
      body: '[Verse]\nAm   G\nHello world',
    };
    const payload = buildCreateSongInput(draft);
    expect(payload).toMatchObject({
      title: 'Midnight Sketch',
      artist: 'Original',
      tonality: 'Am',
      capo: 2,
      bpm: 96,
      tuning: 'Drop D',
      type: 'Chords',
      source_font: 'roboto-mono',
    });

    const hebrewPayload = buildCreateSongInput({ ...draft, title: 'שיר חדש', body: 'Am\nשלום עולם' });
    expect(hebrewPayload.source_font).toBe('cousine');

    const tabOnly = buildCreateSongInput({ ...EMPTY_SONG_DRAFT, title: 'Riff', body: SIX_STRING_TAB_TEMPLATE });
    expect(tabOnly.type).toBe('Tab');

    const preview = buildPreviewSong({ ...EMPTY_SONG_DRAFT, body: 'C\nTest' });
    expect(preview.title).toBe('Untitled song');
    expect(preview.artist).toBe('Original');
    expect(preview.sections).toHaveLength(1);
  });
});

describe('song editor insert helpers and keyboard actions', () => {
  it('inserts section headers cleanly at start or after existing lines', () => {
    const first = insertSectionAtCursor('', 0, 0, 'Verse');
    expect(first.value).toBe('[Verse]\n');
    expect(first.selectionStart).toBe(first.value.length);

    const second = insertSectionAtCursor('[Verse]\nHello world', 19, 19, '[Chorus]');
    expect(second.value).toBe('[Verse]\nHello world\n\n[Chorus]\n');
  });

  it('inserts chords above the cursor column on lyric lines and reuses existing chord rows', () => {
    const lyric = 'Quiet night above';
    const first = insertChordAtCursor(lyric, 6, 6, 'Am');
    expect(first.value).toBe('      Am\nQuiet night above');
    expect(first.selectionStart).toBe('      Am\n'.length + 6);

    const secondCol = '      Am\n'.length + 12;
    const second = insertChordAtCursor(first.value, secondCol, secondCol, 'G');
    expect(second.value).toBe('      Am    G\nQuiet night above');
  });

  it('inserts chords directly when already on a chord or empty line', () => {
    const direct = insertChordAtCursor('Am ', 3, 3, 'G');
    expect(direct.value).toBe('Am G ');
    expect(direct.selectionStart).toBe(5);

    const onEmptyLine = insertChordAtCursor('', 0, 0, 'C');
    expect(onEmptyLine.value).toBe('C ');
    expect(onEmptyLine.selectionStart).toBe(2);
  });

  it('uses chord-over-lyrics format in the built-in example without inline bracket syntax', () => {
    for (const line of EXAMPLE_SONG_BODY.split('\n')) {
      expect(parseInlineChordLine(line)).toBeNull();
    }
    const sections = parseSongEditorBody(EXAMPLE_SONG_BODY);
    expect(sections.map((section) => section.name)).toEqual(['Intro', 'Verse', 'Chorus']);
  });

  it('inserts a 6-string guitar tab block and places the cursor after e|', () => {
    const inserted = insertTabBlockAtCursor('[Intro]', 7, 7);
    expect(inserted.value).toContain(SIX_STRING_TAB_TEMPLATE);
    expect(inserted.value.slice(inserted.selectionStart - 2, inserted.selectionStart)).toBe('e|');
  });

  it('handles Tab and Shift+Tab indentation without losing selection boundaries', () => {
    const single = applyTabKeyToEditor('Am', 2, 2, false);
    expect(single).toEqual({ value: 'Am  ', selectionStart: 4, selectionEnd: 4 });

    const multi = applyTabKeyToEditor('Am\nHello', 0, 8, false);
    expect(multi.value).toBe('  Am\n  Hello');

    const unindented = applyTabKeyToEditor(multi.value, multi.selectionStart, multi.selectionEnd, true);
    expect(unindented.value).toBe('Am\nHello');
  });
});

describe('song editor validation and local draft persistence', () => {
  it('validates required title, non-empty body, and optional numeric ranges', () => {
    expect(validateSongDraft(EMPTY_SONG_DRAFT)).toEqual({
      title: 'Enter a song title.',
      body: 'Add lyrics, chords, or tabs for your song.',
    });

    expect(validateSongDraft({
      ...EMPTY_SONG_DRAFT,
      title: 'Song',
      body: '[Verse]\nC\nHello',
      bpm: '400',
      capo: '25',
    })).toEqual({
      bpm: 'BPM must be a whole number between 30 and 300.',
      capo: 'Capo must be between 0 and 24.',
    });

    expect(validateSongDraft({
      ...EMPTY_SONG_DRAFT,
      title: 'Song',
      body: 'C\nHello',
      bpm: '110',
      capo: '14',
    })).toEqual({});
  });

  it('autosaves, restores, and clears drafts safely in storage', () => {
    const storage = memoryStorage();
    expect(loadCreateSongDraft(storage)).toBeNull();
    expect(isDraftEmpty(EMPTY_SONG_DRAFT)).toBe(true);

    const draft: SongDraft = {
      title: 'Draft Song',
      artist: 'Me',
      tonality: 'G',
      capo: '2',
      bpm: '100',
      tuning: 'Standard',
      body: '[Verse]\nG  D\nLine one',
    };
    saveCreateSongDraft(draft, storage);
    expect(storage.map.has(CREATE_SONG_DRAFT_KEY)).toBe(true);
    expect(loadCreateSongDraft(storage)).toEqual(draft);

    // Clearing via empty draft removes the key.
    saveCreateSongDraft(EMPTY_SONG_DRAFT, storage);
    expect(storage.map.has(CREATE_SONG_DRAFT_KEY)).toBe(false);

    // Explicit clear removes saved drafts.
    saveCreateSongDraft(draft, storage);
    clearCreateSongDraft(storage);
    expect(loadCreateSongDraft(storage)).toBeNull();

    // Corrupt JSON does not throw.
    storage.setItem(CREATE_SONG_DRAFT_KEY, '{not-json');
    expect(loadCreateSongDraft(storage)).toBeNull();
  });
});

describe('personal version editor conversion', () => {
  const catalogSong: Song = {
    id: 'song-1',
    title: 'Perfect',
    artist: 'Ed Sheeran',
    tonality: 'Ab',
    capo: 1,
    bpm: 64,
    tuning: 'Standard',
    album_cover_url: 'https://example.test/cover.jpg',
    raw_content: '[Intro]\n[ch]G[/ch] [ch]Em[/ch]\n[tab]e|---0---|[/tab]',
    strummings: [{ part: 'Main', denominator: 8, bpm: 64, is_triplet: false, measures: [1, 202] }],
    sections: [
      {
        name: 'Intro',
        lines: [
          { type: 'tab', lines: ['e|---0---3---|', 'B|---1---0---|', 'G|---0---0---|', 'D|---2---0---|', 'A|---3---2---|', 'E|-------3---|'] },
        ],
      },
      {
        name: 'Verse 1',
        lines: [
          { type: 'chords', chords: [{ chord: 'G', position: 0 }, { chord: 'Em', position: 16 }] },
          { type: 'lyrics', text: 'I found a love for me' },
          { type: 'empty' },
          { type: 'chords', chords: [{ chord: 'C', position: 0 }] },
          { type: 'lyrics', text: 'Darling just dive' },
        ],
      },
    ],
  };

  it('rebuilds editor body from sections when raw_content is provider markup', () => {
    const body = editorBodyFromSong(catalogSong);
    expect(body).not.toContain('[ch]');
    expect(body).toContain('[Intro]\ne|---0---3---|');
    expect(body).toContain('[Verse 1]\nG               Em\nI found a love for me');

    const draft = draftFromSong(catalogSong);
    expect(draft).toMatchObject({ title: 'Perfect', artist: 'Ed Sheeran', tonality: 'Ab', capo: '1', bpm: '64', tuning: 'Standard' });

    const roundTrip = parseSongEditorBody(body);
    expect(roundTrip.map((section) => section.name)).toEqual(['Intro', 'Verse 1']);
    const verse = roundTrip[1];
    expect(verse.lines[0]).toEqual({ type: 'chords', chords: [{ chord: 'G', position: 0 }, { chord: 'Em', position: 16 }] });
    expect(verse.lines[1]).toEqual({ type: 'lyrics', text: 'I found a love for me' });
    expect(roundTrip[0].lines.some((line) => line.type === 'tab')).toBe(true);
  });

  it('keeps editor-authored raw_content verbatim and builds a personal version preserving identity', () => {
    const personal: Song = { ...catalogSong, raw_content: '[Verse]\nAm\nMy words' };
    expect(editorBodyFromSong(personal)).toBe('[Verse]\nAm\nMy words');

    const draft = { ...draftFromSong(catalogSong), capo: '', body: '[Verse]\nAm   G\nEdited line' };
    const saved = buildPersonalVersionSong(catalogSong, draft);
    expect(saved.id).toBe('song-1');
    expect(saved.album_cover_url).toBe(catalogSong.album_cover_url);
    expect(saved.strummings).toEqual(catalogSong.strummings);
    expect(saved.capo).toBeUndefined();
    expect(saved.status).toBeUndefined();
    expect(saved.raw_content).toBe(draft.body);
    expect(saved.sections?.[0].lines[1]).toEqual({ type: 'lyrics', text: 'Edited line' });
    // Reopening the saved personal version restores the exact editor body.
    expect(editorBodyFromSong(saved)).toBe(draft.body);
  });

  it('renders Edit my version mode with Save my version and no draft/save-to-library actions', () => {
    const markup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        initialSong: catalogSong,
        personalVersionOf: catalogSong,
        onSongCreated: () => undefined,
        onOpenInReader: () => undefined,
      }),
    );
    expect(markup).toContain('>Edit my version<');
    expect(markup).toContain('>Save my version<');
    expect(markup).not.toContain('>Save draft<');
    expect(markup).not.toContain('>Save to library<');
    expect(markup).not.toContain('>Publish<');
    expect(markup).not.toContain('>Open in reader</button>');
    expect(markup).toContain('I found a love for me');
    // Personal editing must not autosave over the local Create draft.
    expect(createScreenSource).toContain('if (personalMode) return;');
    expect(createScreenSource).toContain('api.savePersonalSong');
  });

  it('renders Edit song mode for user-owned published songs and saves the song directly', () => {
    const ownSong: Song = {
      id: 'user-own-1',
      title: 'Campfire Original',
      artist: 'Me',
      tonality: 'Am',
      user_owned: true,
      status: 'published',
      raw_content: '[Verse]\nAm   G\nMy own lines',
    };
    const markup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        initialSong: ownSong,
        editingSong: ownSong,
        onSongCreated: () => undefined,
        onOpenInReader: () => undefined,
      }),
    );
    expect(markup).toContain('>Edit song<');
    expect(markup).toContain('>Save song<');
    expect(markup).not.toContain('>Edit my version<');
    expect(markup).not.toContain('>Save my version<');
    expect(markup).not.toContain('>Save draft<');
    expect(markup).not.toContain('>Save to library<');
    expect(markup).not.toContain('>Open in reader</button>');
    expect(markup).toContain('My own lines');
    expect(createScreenSource).toContain('if (editOwnSongMode) return;');
    expect(createScreenSource).toContain('api.updateSong(editingSong.id, payload)');
  });
});

describe('CreateSongScreen Hebrew RTL editing and preview support', () => {
  it('auto-detects Hebrew direction immediately even with blank title/artist or English section scaffolding', () => {
    expect(draftDirection(EMPTY_SONG_DRAFT)).toBe('ltr');
    expect(draftDirection({ title: 'שיר חדש', artist: '', body: '' })).toBe('rtl');
    expect(draftDirection({ title: '', artist: 'Original', body: '[Verse]\nAm   G\nשלום עולם' })).toBe('rtl');
    expect(draftDirection({ title: '', artist: '', body: '[פתיחה]\nAm   G' })).toBe('rtl');
    expect(draftDirection({ title: 'English Song', artist: 'Artist', body: '[Verse]\nAm   G\nHello world' })).toBe('ltr');

    // Preview and saved payloads use Cousine for Hebrew even when title/artist are short or defaulted.
    const hebrewPreview = buildPreviewSong({ ...EMPTY_SONG_DRAFT, body: '[Verse]\nAm\nשלום' });
    expect(hebrewPreview.source_font).toBe('cousine');
    const hebrewSaved = buildCreateSongInput({ ...EMPTY_SONG_DRAFT, title: 'אור', artist: '', body: 'Am\nשלום' });
    expect(hebrewSaved.source_font).toBe('cousine');
  });

  it('inserts chords at mirrored RTL columns so editor and reader align over the Hebrew cursor character', () => {
    const lyric = 'שלום עולם';
    // Caret at index 0 (rightmost Hebrew char ש) places Am at the right end of the chord row.
    const atStart = insertChordAtCursor(lyric, 0, 0, 'Am', { rtl: true });
    expect(atStart.value).toBe('       Am\nשלום עולם');
    expect(atStart.selectionStart).toBe('       Am\n'.length);

    // Caret at index 5 (before ע) places G at column 3 with 5 trailing spaces.
    const secondCaret = '       Am\n'.length + 5;
    const withSecond = insertChordAtCursor(atStart.value, secondCaret, secondCaret, 'G', { rtl: true });
    expect(withSecond.value).toBe('   G   Am\nשלום עולם');
  });

  it('applies RTL dir, gutter placement, Cousine monospace font, bidi-safe textarea, and RTL preview', () => {
    const hebrewMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        initialDraft: {
          ...EMPTY_SONG_DRAFT,
          title: 'שיר בעברית',
          body: '[בית]\nAm   G\nמילים לשיר בעברית',
        },
        onSongCreated: () => undefined,
      }),
    );

    expect(hebrewMarkup).toContain('class="create-editor-frame is-rtl" dir="rtl"');
    expect(hebrewMarkup).toMatch(/<textarea[^>]*id="create-song-body"[^>]*dir="rtl"/);
    expect(hebrewMarkup).toContain('class="create-preview-header" dir="rtl"');
    expect(hebrewMarkup).toMatch(/class="sheet hebrew-font-cousine song-font-cousine" dir="rtl"/);
    expect(hebrewMarkup).toMatch(/<input[^>]*id="create-song-title"[^>]*dir="auto"/);

    const englishMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        initialDraft: {
          ...EMPTY_SONG_DRAFT,
          title: 'Campfire',
          body: '[Verse]\nAm   G\nQuiet strings',
        },
        onSongCreated: () => undefined,
      }),
    );
    expect(englishMarkup).toContain('class="create-editor-frame" dir="ltr"');
    expect(englishMarkup).toMatch(/<textarea[^>]*id="create-song-body"[^>]*dir="ltr"/);

    // CSS styles logical gutter border, RTL Cousine font, bidi-safe plaintext editing, and stable scrollbar gutters.
    expect(createCssSource).toContain('border-inline-end: 1px solid var(--border-subtle);');
    expect(createCssSource).toMatch(/\.create-editor-frame\.is-rtl \.create-editor-textarea\s*\{[^}]*font-family:\s*'Cousine',\s*var\(--font-mono\);[^}]*direction:\s*rtl;[^}]*text-align:\s*right;[^}]*unicode-bidi:\s*plaintext;/);
    expect(createCssSource).toMatch(/\.create-editor-textarea\s*\{[^}]*scrollbar-gutter:\s*stable;/);
    expect(createCssSource).toMatch(/\.create-preview-pane\s*\{[^}]*overflow-y:\s*auto;[^}]*scrollbar-gutter:\s*stable;/);
  });
});

describe('CreateSongScreen editor UI', () => {
  it('renders Undo/Redo controls and omits inline chord mode UI', () => {
    const markup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        onSongCreated: () => undefined,
      }),
    );

    expect(markup).toContain('aria-label="Undo"');
    expect(markup).toContain('aria-label="Redo"');
    expect(markup).not.toContain('Inline [C]');
    expect(markup).not.toContain('Above line');
    expect(markup).not.toContain('inline brackets');

    // No inline chord toggle or example card remains in the screen or stylesheet.
    expect(createScreenSource).not.toContain('ChordInsertMode');
    expect(createScreenSource).not.toContain('create-chord-mode');
    expect(createScreenSource).not.toContain('Inline [C]');
    expect(createScreenSource).not.toContain('Above line');
    expect(createScreenSource).not.toContain('Inline bracket chords');
    expect(createCssSource).not.toContain('.create-chord-mode');

    // Guide keeps a single-line paste compatibility mention for pasted ChordPro-style [C] chords.
    expect(createScreenSource).toContain(
      'Pasted ChordPro-style [C] chords are also accepted and converted to aligned chord rows.',
    );

    // Editor wires self-contained history and intercepts browser undo/redo.
    expect(createScreenSource).toContain('resolveUndoShortcut');
    expect(createScreenSource).toContain("'historyUndo'");
    expect(createScreenSource).toContain("'historyRedo'");
  });

  it('renders Save draft and Save to library actions, private copy, tuning presets dropdown, and custom tuning input when needed', () => {
    const markup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        onSongCreated: () => undefined,
      }),
    );

    expect(markup).toContain('>Save draft<');
    expect(markup).toContain('>Save to library<');
    expect(markup).not.toContain('>Publish<');
    expect(markup).not.toMatch(/publish/i);
    expect(markup).toContain('Demo mode · Drafts and songs are saved only in this browser.');
    expect(markup).toContain('<select id="create-song-tuning"');
    for (const preset of TUNING_PRESETS) {
      expect(markup).toContain(preset.label);
    }
    expect(markup).toContain(`value="${CUSTOM_TUNING_OPTION}"`);
    expect(markup).toContain('>Custom...<');
    expect(markup).not.toContain('id="create-song-tuning-custom"');

    // Reopening a draft with a custom tuning reveals the custom tuning input and reflects tuning in preview tabs.
    const customDraft: Song = {
      id: 'user-draft-1',
      title: 'Open Sketch',
      artist: 'Me',
      tuning: 'C G C G C e',
      status: 'draft',
      user_owned: true,
      raw_content: [
        '[Intro]',
        'e|---0---3---|',
        'B|---1---0---|',
        'G|---0---0---|',
        'D|---2---0---|',
        'A|---3---2---|',
        'E|-------3---|',
      ].join('\n'),
    };
    const reopenedMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        initialSong: customDraft,
        onSongCreated: () => undefined,
      }),
    );
    expect(reopenedMarkup).toContain('>Edit draft<');
    expect(reopenedMarkup).toContain('id="create-song-tuning-custom"');
    expect(reopenedMarkup).toContain('value="C G C G C e"');
    expect(reopenedMarkup).toContain('aria-label="Tablature, e C G C G C"');

    // Signed-out state keeps Save draft available for local drafts and uses private library copy.
    const signedOutMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: false,
        onSongCreated: () => undefined,
      }),
    );
    expect(signedOutMarkup).toContain('>Save draft<');
    expect(createScreenSource).toContain('Sign in to sync drafts and save songs to your library. Drafts stay saved on this device.');
    expect(createScreenSource).toContain('Sign in to save songs to your library. Your draft stays saved locally on this device.');
    expect(createScreenSource).toContain('Could not save your song. Your draft is still here.');
    expect(createScreenSource).toContain("title=\"View song in full reader\"");
    expect(createScreenSource).not.toContain('Publishing...');
    expect(createScreenSource).not.toContain('Sign in to publish');
    expect(createScreenSource).not.toContain('as if published');
    expect(createScreenSource).not.toContain('Drafts and published songs');
    expect(createScreenSource).not.toContain('publish songs');
  });

  it('renders artist combobox and Open in reader action in the editor', () => {
    const emptyMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        onSongCreated: () => undefined,
        onOpenInReader: () => undefined,
      }),
    );
    expect(emptyMarkup).toContain('role="combobox"');
    expect(emptyMarkup).toMatch(/class="create-action-secondary create-reader-button"[^>]*disabled=""[^>]*>Open in reader<\/button>/);

    const populatedMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        initialDraft: {
          ...EMPTY_SONG_DRAFT,
          title: 'Unsaved Sketch',
          artist: 'Daft Punk',
          body: '[Verse]\nAm   G\nHello world',
        },
        onSongCreated: () => undefined,
        onOpenInReader: () => undefined,
      }),
    );
    expect(populatedMarkup).toContain('>Open in reader</button>');
    expect(populatedMarkup).not.toMatch(/create-reader-button"[^>]*disabled=""/);
  });

  it('renders Key as a select dropdown with major/minor keys, None option, and custom key preservation', () => {
    expect(KEY_OPTIONS).toEqual([...MAJOR_KEY_OPTIONS, ...MINOR_KEY_OPTIONS]);
    for (const expectedKey of ['C', 'G', 'D', 'F#', 'Gb', 'Bb', 'Am', 'Em', 'C#m', 'F#m', 'Bbm']) {
      expect(KEY_OPTIONS).toContain(expectedKey);
    }

    expect(resolveCustomKeyOption('')).toBeNull();
    expect(resolveCustomKeyOption('   ')).toBeNull();
    expect(resolveCustomKeyOption('Am')).toBeNull();
    expect(resolveCustomKeyOption('F#')).toBeNull();
    expect(resolveCustomKeyOption('D dorian')).toBe('D dorian');
    expect(resolveCustomKeyOption('C major')).toBe('C major');

    const emptyMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        onSongCreated: () => undefined,
      }),
    );
    expect(emptyMarkup).toContain('<select id="create-song-key"');
    expect(emptyMarkup).not.toContain('id="create-song-key-list"');
    expect(emptyMarkup).not.toContain('<datalist');
    expect(emptyMarkup).toMatch(/<option(?=[^>]*value="")(?=[^>]*selected="")[^>]*>None<\/option>/);
    expect(emptyMarkup).toContain('<optgroup label="Major">');
    expect(emptyMarkup).toContain('<optgroup label="Minor">');
    for (const keyName of KEY_OPTIONS) {
      expect(emptyMarkup).toContain(`value="${keyName}"`);
    }

    const standardKeyMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        initialSong: {
          id: 'song-std-key',
          title: 'Standard Key Song',
          artist: 'Me',
          tonality: 'F#m',
          status: 'draft',
          user_owned: true,
          raw_content: 'F#m\nHello',
        },
        onSongCreated: () => undefined,
      }),
    );
    expect(standardKeyMarkup).toMatch(/<option(?=[^>]*value="F#m")(?=[^>]*selected="")[^>]*>F#m<\/option>/);
    expect(standardKeyMarkup.match(/value="F#m"/g)).toHaveLength(1);

    const customKeyMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        initialSong: {
          id: 'song-custom-key',
          title: 'Modal Sketch',
          artist: 'Me',
          tonality: 'D dorian',
          status: 'draft',
          user_owned: true,
          raw_content: 'Dm\nHello',
        },
        onSongCreated: () => undefined,
      }),
    );
    expect(customKeyMarkup).toMatch(/<option(?=[^>]*value="D dorian")(?=[^>]*selected="")[^>]*>D dorian<\/option>/);
  });

  it('renders Capo as a number-only 0-24 input, sanitizes/clamps values, and preserves validation and monospace styling', () => {
    expect(CAPO_MIN).toBe(0);
    expect(CAPO_MAX).toBe(24);

    // Keydown guard allows digits, navigation/control keys, and modifier shortcuts, and blocks non-digits.
    for (const digit of ['0', '1', '5', '9']) {
      expect(isAllowedCapoKey(digit)).toBe(true);
    }
    for (const navKey of ['Backspace', 'Delete', 'Tab', 'ArrowUp', 'ArrowDown', 'Enter', 'Escape']) {
      expect(isAllowedCapoKey(navKey)).toBe(true);
    }
    expect(isAllowedCapoKey('v', { ctrlKey: true })).toBe(true);
    expect(isAllowedCapoKey('c', { metaKey: true })).toBe(true);
    for (const blocked of ['a', 'e', 'E', '+', '-', '.', ',', ' ']) {
      expect(isAllowedCapoKey(blocked)).toBe(false);
    }

    // Input normalization allows empty, clamps 0..24, and rejects non-numeric strings.
    expect(normalizeCapoInput('', '3')).toBe('');
    expect(normalizeCapoInput('   ', '3')).toBe('');
    expect(normalizeCapoInput('0')).toBe('0');
    expect(normalizeCapoInput('05')).toBe('5');
    expect(normalizeCapoInput('12')).toBe('12');
    expect(normalizeCapoInput('13')).toBe('13');
    expect(normalizeCapoInput('14')).toBe('14');
    expect(normalizeCapoInput('24')).toBe('24');
    expect(normalizeCapoInput('25')).toBe('24');
    expect(normalizeCapoInput('99')).toBe('24');
    expect(normalizeCapoInput('-1')).toBe('0');
    expect(normalizeCapoInput('-8')).toBe('0');
    expect(normalizeCapoInput('abc', '4')).toBe('4');
    expect(normalizeCapoInput('2a', '4')).toBe('4');
    expect(normalizeCapoInput('2.5', '4')).toBe('4');
    expect(normalizeCapoInput('1e2', '4')).toBe('4');
    expect(normalizeCapoInput('-', '4')).toBe('4');
    expect(normalizeCapoInput('+3', '4')).toBe('4');
    expect(normalizeCapoInput('abc')).toBe('');

    // Validation keeps empty and 0..24 valid and rejects non-integer or out-of-range values.
    const validBase: SongDraft = { ...EMPTY_SONG_DRAFT, title: 'Song', body: 'C\nHello' };
    expect(validateSongDraft({ ...validBase, capo: '' })).toEqual({});
    expect(validateSongDraft({ ...validBase, capo: '0' })).toEqual({});
    expect(validateSongDraft({ ...validBase, capo: '12' })).toEqual({});
    expect(validateSongDraft({ ...validBase, capo: '13' })).toEqual({});
    expect(validateSongDraft({ ...validBase, capo: '24' })).toEqual({});
    for (const badCapo of ['-1', '25', '2.5', 'abc']) {
      expect(validateSongDraft({ ...validBase, capo: badCapo })).toEqual({
        capo: 'Capo must be between 0 and 24.',
      });
    }

    // Capo 0 and empty both mean no capo; 1..24 are preserved in preview, reader, and save payloads.
    expect(buildCreateSongInput({ ...validBase, capo: '' }).capo).toBeUndefined();
    expect(buildCreateSongInput({ ...validBase, capo: '0' }).capo).toBeUndefined();
    expect(buildCreateSongInput({ ...validBase, capo: '4' }).capo).toBe(4);
    expect(buildCreateSongInput({ ...validBase, capo: '14' }).capo).toBe(14);
    expect(buildCreateSongInput({ ...validBase, capo: '24' }).capo).toBe(24);
    expect(buildPreviewSong({ ...validBase, capo: '0' }).capo).toBeUndefined();
    expect(buildPreviewSong({ ...validBase, capo: '4' }).capo).toBe(4);
    expect(buildPreviewSong({ ...validBase, capo: '15' }).capo).toBe(15);
    expect(buildDraftReaderSong({ ...validBase, capo: '16' }).capo).toBe(16);

    const markup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        initialDraft: { ...validBase, capo: '14' },
        onSongCreated: () => undefined,
      }),
    );
    expect(markup).not.toContain('<select id="create-song-capo"');
    expect(markup).toMatch(
      /<input(?=[^>]*id="create-song-capo")(?=[^>]*type="number")(?=[^>]*inputmode="numeric")(?=[^>]*min="0")(?=[^>]*max="24")(?=[^>]*step="1")(?=[^>]*value="14")[^>]*>/i,
    );
    expect(createScreenSource).toContain('isAllowedCapoKey');
    expect(createScreenSource).toContain('normalizeCapoInput');
    expect(createScreenSource).toContain('validity?.badInput');
    expect(createCssSource).toContain('.create-song-page input');
    expect(createCssSource).toContain('.create-song-page select');
    expect(createCssSource).toContain('font-family: var(--font-mono)');
  });
});

describe('draft reader conversion and Library draft actions', () => {
  it('builds a full local Song for unsaved drafts and preserves saved draft id and strummings', () => {
    const unsaved = buildDraftReaderSong({
      ...EMPTY_SONG_DRAFT,
      title: 'Campfire Draft',
      artist: '',
      tonality: 'Am',
      capo: '2',
      bpm: '108',
      tuning: 'Drop D',
      body: '[Verse]\nAm   G\nPlay it live',
    });
    expect(unsaved).toMatchObject({
      id: DRAFT_PREVIEW_SONG_ID,
      title: 'Campfire Draft',
      artist: 'Original',
      tonality: 'Am',
      capo: 2,
      bpm: 108,
      tuning: 'Drop D',
      type: 'Chords',
      user_owned: true,
      status: 'draft',
    });
    expect(unsaved.sections).toHaveLength(1);

    const strummings = [{ part: 'Chorus', denominator: 8, bpm: 108, is_triplet: false, measures: [1, 202, 1, 101, 202, 101, 1, 101] }];
    const saved = buildDraftReaderSong(
      { ...EMPTY_SONG_DRAFT, id: 'user-draft-7', title: '', body: 'C\nTest' },
      { id: 'user-draft-7', title: 'Old', artist: 'Daft Punk', strummings },
    );
    expect(saved.id).toBe('user-draft-7');
    expect(saved.title).toBe('Untitled draft');
    expect(saved.strummings).toEqual(strummings);

    const normalizedSaved = prepareSavedDraftForReader({
      id: 'user-draft-8',
      title: '',
      artist: '',
      raw_content: '[Chorus]\nG   D\nSing loud',
      strummings,
      status: 'draft',
    });
    expect(normalizedSaved.title).toBe('Untitled draft');
    expect(normalizedSaved.artist).toBe('Original');
    expect(normalizedSaved.status).toBe('draft');
    expect(normalizedSaved.user_owned).toBe(true);
    expect(normalizedSaved.sections).toHaveLength(1);
    expect(normalizedSaved.strummings).toEqual(strummings);
  });

  it('opens saved Library drafts in the reader from the card and in the editor from the Edit button', () => {
    const draftSong: Song = { id: 'user-draft', title: 'Rough Idea', artist: 'Me', user_owned: true, status: 'draft' };
    const markup = renderToStaticMarkup(
      createElement(LibraryScreen, {
        data: {
          playlists: [{ id: 'liked', name: 'Liked Songs', kind: 'liked' }],
          items: [],
          songs: [draftSong],
        },
        refresh: () => undefined,
        openSong: () => undefined,
        openDraft: () => undefined,
        openDraftInReader: () => undefined,
        openArtist: () => undefined,
        addToQueue: () => undefined,
        openPlaylist: () => undefined,
        closePlaylist: () => undefined,
      }),
    );

    expect(markup).toContain('aria-label="Open Rough Idea"');
    expect(markup).toContain('aria-label="Edit Rough Idea"');
    expect(markup).toContain('class="library-draft-edit"');
    expect(libraryScreenSource).toContain('openSong={() => openDraftInReader(song)}');
    expect(libraryScreenSource).toContain('onClick={() => openDraft(song)}');
    expect(mainSource).toContain('openDraftInReader={openDraftInReader}');
    expect(mainSource).toContain('onOpenInReader={openDraftPreview}');
    expect(mainSource).toContain('draftMode={readerDraftMode}');
    expect(mainSource).toContain('savedArtists={library.artists ?? []}');
    expect(mainSource).toContain('librarySongs={library.songs}');
  });
});

describe('draft/publish model, tuning presets, and tuning-aware tab insertion', () => {
  it('supports draft validation, payload status, and reopening a saved draft into the editor', () => {
    expect(validateSongDraft(EMPTY_SONG_DRAFT, 'draft')).toEqual({
      title: 'Add a title or song content before saving a draft.',
    });
    expect(validateSongDraft({ ...EMPTY_SONG_DRAFT, title: 'Work in progress' }, 'draft')).toEqual({});
    expect(validateSongDraft({ ...EMPTY_SONG_DRAFT, body: 'Am\nFirst idea' }, 'draft')).toEqual({});
    expect(validateSongDraft({ ...EMPTY_SONG_DRAFT, title: 'Bad BPM', bpm: '999' }, 'draft')).toEqual({
      bpm: 'BPM must be a whole number between 30 and 300.',
    });

    const draftPayload = buildCreateSongInput(
      { ...EMPTY_SONG_DRAFT, title: 'Sketch', tuning: 'DADGAD', body: '[Verse]\nD\nIdea' },
      'draft',
    );
    expect(draftPayload).toMatchObject({
      title: 'Sketch',
      artist: '',
      tuning: 'DADGAD',
      status: 'draft',
      raw_content: '[Verse]\nD\nIdea',
    });

    const publishPayload = buildCreateSongInput(
      { ...EMPTY_SONG_DRAFT, title: 'Sketch', tuning: 'DADGAD', body: '[Verse]\nD\nIdea' },
      'published',
    );
    expect(publishPayload).toMatchObject({
      title: 'Sketch',
      artist: 'Original',
      tuning: 'DADGAD',
      status: 'published',
      raw_content: '[Verse]\nD\nIdea',
    });

    const restored = draftFromSong({
      id: 'user-42',
      title: 'Sketch',
      artist: 'Me',
      tonality: 'D',
      capo: 2,
      bpm: 112,
      tuning: 'Open D',
      status: 'draft',
      raw_content: '[Intro]\nd |---0---|',
    });
    expect(restored).toEqual({
      id: 'user-42',
      title: 'Sketch',
      artist: 'Me',
      tonality: 'D',
      capo: '2',
      bpm: '112',
      tuning: 'Open D',
      body: '[Intro]\nd |---0---|',
    });
    expect(draftsEqual(restored, { ...restored })).toBe(true);
    expect(draftsEqual(restored, { ...restored, title: 'Changed' })).toBe(false);

    const storage = memoryStorage();
    saveCreateSongDraft(restored, storage);
    expect(loadCreateSongDraft(storage)).toEqual(restored);
  });

  it('matches tuning presets case-insensitively and identifies custom tunings', () => {
    expect(TUNING_PRESETS.map((preset) => preset.value)).toEqual([
      'Standard',
      'Drop D',
      'Half-step down',
      'Whole-step down',
      'Open G',
      'Open D',
      'DADGAD',
    ]);
    expect(findTuningPreset('')).toBe('Standard');
    expect(findTuningPreset('drop d')).toBe('Drop D');
    expect(findTuningPreset('DADGAD')).toBe('DADGAD');
    expect(findTuningPreset('Whole-step down')).toBe('Whole-step down');
    expect(findTuningPreset('C G C G C e')).toBeNull();
  });

  it('builds and inserts tuning-aware tab templates ordered high-to-low', () => {
    expect(buildTabBlockTemplate('Standard')).toBe(SIX_STRING_TAB_TEMPLATE);
    expect(buildTabBlockTemplate('Drop D').split('\n').map((line) => line.split('|')[0])).toEqual([
      'e', 'B', 'G', 'D', 'A', 'D',
    ]);
    expect(buildTabBlockTemplate('Half-step down').split('\n').map((line) => line.split('|')[0])).toEqual([
      'eb', 'Bb', 'Gb', 'Db', 'Ab', 'Eb',
    ]);
    expect(buildTabBlockTemplate('Whole-step down').split('\n').map((line) => line.split('|')[0])).toEqual([
      'd', 'A', 'F', 'C', 'G', 'D',
    ]);
    expect(buildTabBlockTemplate('Open G').split('\n').map((line) => line.split('|')[0])).toEqual([
      'd', 'B', 'G', 'D', 'G', 'D',
    ]);
    // Open D pads single-char labels to align pipes with F#.
    expect(buildTabBlockTemplate('Open D').split('\n').map((line) => line.split('|')[0])).toEqual([
      'd ', 'A ', 'F#', 'D ', 'A ', 'D ',
    ]);
    expect(buildTabBlockTemplate('DADGAD').split('\n').map((line) => line.split('|')[0])).toEqual([
      'd', 'A', 'G', 'D', 'A', 'D',
    ]);
    expect(buildTabBlockTemplate('C G C G C e').split('\n').map((line) => line.split('|')[0])).toEqual([
      'e', 'C', 'G', 'C', 'G', 'C',
    ]);

    const insertedFlat = insertTabBlockAtCursor('[Intro]', 7, 7, 'Half-step down');
    expect(insertedFlat.value).toContain('eb|--------------------------------|');
    expect(insertedFlat.value.slice(insertedFlat.selectionStart - 3, insertedFlat.selectionStart)).toBe('eb|');
  });

  it('relabels existing tab blocks from Standard to Drop D and custom tunings without touching fret numbers', () => {
    const body = [
      'e|---0h2p0---12/14---(10)---| (x2)',
      'B|---1-------12-------------|',
      'G|---2-------14b16---full---|',
      'D|---2----------------------|',
      'A|---0----------------------|',
      'E|-----------0--------------|',
    ].join('\n');

    const caretOnFret = body.indexOf('12/14');
    const dropD = relabelTabBlocksForTuning(body, caretOnFret, caretOnFret, 'Drop D');
    expect(dropD.value).toBe([
      'e|---0h2p0---12/14---(10)---| (x2)',
      'B|---1-------12-------------|',
      'G|---2-------14b16---full---|',
      'D|---2----------------------|',
      'A|---0----------------------|',
      'D|-----------0--------------|',
    ].join('\n'));
    expect(dropD.selectionStart).toBe(dropD.value.indexOf('12/14'));
    expect(dropD.selectionEnd).toBe(dropD.selectionStart);

    // Every staff line's content from `|` onward is untouched.
    const originalBodies = body.split('\n').map((line) => line.slice(line.indexOf('|')));
    const dropDBodies = dropD.value.split('\n').map((line) => line.slice(line.indexOf('|')));
    expect(dropDBodies).toEqual(originalBodies);

    // Custom 6-string tuning relabels high-to-low and matches preview staff labels.
    const custom = relabelTabBlocksForTuning(dropD.value, caretOnFret, caretOnFret, 'C G C G C e');
    expect(custom.value.split('\n').map((line) => line.slice(0, line.indexOf('|')))).toEqual([
      'e', 'C', 'G', 'C', 'G', 'C',
    ]);
    expect(custom.value.split('\n').map((line) => line.slice(line.indexOf('|')))).toEqual(originalBodies);

    const preview = buildPreviewSong({ ...EMPTY_SONG_DRAFT, tuning: 'Drop D', body: dropD.value });
    const staff = preview.sections?.[0]?.lines[0]?.staff;
    expect(staff).toBeDefined();
    expect(staff?.labels).toEqual(['e', 'B', 'G', 'D', 'A', 'D']);
    expect(resolveTabStaffLabels(staff!, preview.tuning)).toEqual(['e', 'B', 'G', 'D', 'A', 'D']);

    expect(createScreenSource).toContain('relabelTabBlocksForTuning');
    expect(createScreenSource).toContain('handleTuningChange');
  });

  it('pads labels for accidentals to match template alignment and preserves cursor across width changes', () => {
    const inserted = insertTabBlockAtCursor('', 0, 0, 'Standard');
    expect(inserted.value.slice(inserted.selectionStart - 2, inserted.selectionStart)).toBe('e|');

    const openD = relabelTabBlocksForTuning(
      inserted.value,
      inserted.selectionStart,
      inserted.selectionEnd,
      'Open D',
    );
    expect(openD.value).toBe(`${buildTabBlockTemplate('Open D')}\n`);
    expect(openD.value.slice(openD.selectionStart - 3, openD.selectionStart)).toBe('d |');
    expect(openD.selectionEnd).toBe(openD.selectionStart);

    // Half-step down uses 2-char flat labels on every string.
    const halfStep = relabelTabBlocksForTuning(
      openD.value,
      openD.selectionStart,
      openD.selectionEnd,
      'Half-step down',
    );
    expect(halfStep.value).toBe(`${buildTabBlockTemplate('Half-step down')}\n`);
    expect(halfStep.value.slice(halfStep.selectionStart - 3, halfStep.selectionStart)).toBe('eb|');

    // Switching back to Standard strips padding spaces cleanly and shifts cursor back.
    const backToStandard = relabelTabBlocksForTuning(
      halfStep.value,
      halfStep.selectionStart,
      halfStep.selectionEnd,
      'Standard',
    );
    expect(backToStandard.value).toBe(inserted.value);
    expect(backToStandard.selectionStart).toBe(inserted.selectionStart);
    expect(backToStandard.selectionEnd).toBe(inserted.selectionEnd);
  });

  it('never modifies non-tab lines or partial tab fragments and preserves cursor after tab blocks', () => {
    const body = [
      '[Intro]',
      'Am              G',
      'e|---0---3---|',
      'B|---1---0---|',
      'G|---2---0---|',
      'D|---2---0---|',
      'A|---0---2---|',
      'E|-------3---|',
      '(x2)',
      '',
      '[Verse]',
      'E | A | B',
      'Quiet strings before the rain',
      'e|---0---|',
      'B|---1---|',
      'G|---0---|',
    ].join('\n');

    const wordStart = body.indexOf('Quiet');
    const wordEnd = wordStart + 'Quiet'.length;
    const relabeled = relabelTabBlocksForTuning(body, wordStart, wordEnd, 'Open D');

    expect(relabeled.value).toBe([
      '[Intro]',
      'Am              G',
      'd |---0---3---|',
      'A |---1---0---|',
      'F#|---2---0---|',
      'D |---2---0---|',
      'A |---0---2---|',
      'D |-------3---|',
      '(x2)',
      '',
      '[Verse]',
      'E | A | B',
      'Quiet strings before the rain',
      'e|---0---|',
      'B|---1---|',
      'G|---0---|',
    ].join('\n'));
    expect(relabeled.value.slice(relabeled.selectionStart, relabeled.selectionEnd)).toBe('Quiet');
    expect(relabeled.selectionStart).toBe(wordStart + 6);
    expect(relabeled.selectionEnd).toBe(wordEnd + 6);
  });

  it('leaves tab blocks untouched when tuning string count differs and relabels matching blocks', () => {
    const body = [
      '[Guitar]',
      'e|---0---3---|',
      'B|---1---0---|',
      'G|---0---0---|',
      'D|---2---0---|',
      'A|---3---2---|',
      'E|-------3---|',
      '',
      '[Bass]',
      'G|---0---2---|',
      'D|---2---0---|',
      'A|---3-------|',
      'E|-----------|',
    ].join('\n');

    // 4-string custom tuning leaves the 6-string block untouched and relabels the 4-string block.
    const fourString = relabelTabBlocksForTuning(body, 0, 0, 'G C E A');
    expect(fourString.value).toBe([
      '[Guitar]',
      'e|---0---3---|',
      'B|---1---0---|',
      'G|---0---0---|',
      'D|---2---0---|',
      'A|---3---2---|',
      'E|-------3---|',
      '',
      '[Bass]',
      'A|---0---2---|',
      'E|---2---0---|',
      'C|---3-------|',
      'G|-----------|',
    ].join('\n'));

    // 6-string preset leaves the 4-string block untouched and relabels the 6-string block.
    const sixString = relabelTabBlocksForTuning(body, 0, 0, 'Drop D');
    expect(sixString.value).toBe([
      '[Guitar]',
      'e|---0---3---|',
      'B|---1---0---|',
      'G|---0---0---|',
      'D|---2---0---|',
      'A|---3---2---|',
      'D|-------3---|',
      '',
      '[Bass]',
      'G|---0---2---|',
      'D|---2---0---|',
      'A|---3-------|',
      'E|-----------|',
    ].join('\n'));

    // Unparseable or mismatched-only custom tunings are complete no-ops.
    const sevenString = relabelTabBlocksForTuning(body, 5, 5, 'B E A D G B e');
    expect(sevenString).toEqual({ value: body, selectionStart: 5, selectionEnd: 5 });

    const incomplete = relabelTabBlocksForTuning(body, 5, 5, 'C G C');
    expect(incomplete).toEqual({ value: body, selectionStart: 5, selectionEnd: 5 });
  });

  it('restores original tab labels and cursor in a single undo step', () => {
    const initialBody = [
      '[Intro]',
      'e|---0---|',
      'B|---1---|',
      'G|---2---|',
      'D|---2---|',
      'A|---0---|',
      'E|-------|',
      '',
      '[Solo]',
      'e|---5---|',
      'B|---5---|',
      'G|---5---|',
      'D|---7---|',
      'A|---7---|',
      'E|---5---|',
    ].join('\n');

    const beforeCaret = initialBody.indexOf('5---|');
    let history = createEditorHistory(initialBody, beforeCaret, beforeCaret);

    const retuned = relabelTabBlocksForTuning(initialBody, beforeCaret, beforeCaret, 'Open D');
    expect(retuned.value).toContain('F#|---2---|');
    expect(retuned.value).toContain('F#|---5---|');
    expect(retuned.value.slice(retuned.selectionStart, retuned.selectionStart + 5)).toBe('5---|');

    history = recordHistoryEdit(history, retuned, {
      kind: 'discrete',
      beforeSelection: { selectionStart: beforeCaret, selectionEnd: beforeCaret },
    });
    expect(history.entries).toHaveLength(2);

    // Repeating the same tuning is a no-op and does not add a history entry.
    const repeated = relabelTabBlocksForTuning(retuned.value, retuned.selectionStart, retuned.selectionEnd, 'Open D');
    expect(repeated.value).toBe(retuned.value);
    history = recordHistoryEdit(history, repeated, {
      kind: 'discrete',
      beforeSelection: { selectionStart: retuned.selectionStart, selectionEnd: retuned.selectionEnd },
    });
    expect(history.entries).toHaveLength(2);

    // One undo restores both tab blocks and the exact original cursor position.
    const undone = undoEditorHistory(history);
    expect(undone.snapshot).toEqual({
      value: initialBody,
      selectionStart: beforeCaret,
      selectionEnd: beforeCaret,
    });
  });

  it('lists drafts separately in Library My songs with a Draft badge', () => {
    const markup = renderToStaticMarkup(
      createElement(LibraryScreen, {
        data: {
          playlists: [{ id: 'liked', name: 'Liked Songs', kind: 'liked' }],
          items: [],
          songs: [
            { id: 'user-draft', title: 'Rough Idea', artist: 'Me', user_owned: true, status: 'draft' },
            { id: 'user-pub', title: 'Finished Song', artist: 'Me', user_owned: true, status: 'published' },
          ],
        },
        refresh: () => undefined,
        openSong: () => undefined,
        openDraft: () => undefined,
        openArtist: () => undefined,
        addToQueue: () => undefined,
        openPlaylist: () => undefined,
        closePlaylist: () => undefined,
      }),
    );

    expect(markup).toContain('>My songs<');
    expect(markup).toContain('>Drafts<');
    expect(markup).toContain('>Saved<');
    expect(markup).not.toContain('>Published<');
    expect(markup).toContain('meta-badge is-draft">Draft<');
    expect(markup).toContain('Rough Idea');
    expect(markup).toContain('Finished Song');
  });

  it('uses private non-public draft banner copy in the song reader across all draft states', () => {
    const unsavedDraft = buildDraftReaderSong({
      ...EMPTY_SONG_DRAFT,
      title: 'Unsaved Sketch',
      body: '[Verse]\nAm\nHello',
    });
    const unsavedMarkup = renderSongPageMarkup(unsavedDraft, {
      draftMode: 'preview',
      onEditDraft: () => undefined,
    });
    expect(unsavedMarkup).toContain('Unsaved draft · Save in the editor to like or add to playlists.');
    expect(unsavedMarkup).not.toMatch(/publish/i);

    const savedDraftPreview: Song = {
      ...unsavedDraft,
      id: 'user-draft-9',
    };
    const previewMarkup = renderSongPageMarkup(savedDraftPreview, {
      draftMode: 'preview',
      onEditDraft: () => undefined,
    });
    expect(previewMarkup).toContain('Previewing draft · Save in the editor to keep changes.');
    expect(previewMarkup).not.toMatch(/publish/i);

    const savedDraftMarkup = renderSongPageMarkup(savedDraftPreview, {
      draftMode: 'draft',
      onEditDraft: () => undefined,
    });
    expect(savedDraftMarkup).toContain('Saved draft · Save to library in the editor when ready.');
    expect(savedDraftMarkup).not.toMatch(/publish/i);
    expect(songPageSource).not.toMatch(/publish/i);
  });

  it('parses and renders pre-section content as an info block in both editor preview and reader', () => {
    const bodyWithPreSection = [
      'Capo 2, strum softly',
      'Am      G',
      'Opening chord feel',
      '',
      '[Intro]',
      'Am   G',
      '',
      '[Verse 1]',
      'C          G',
      'Quiet night above the street',
    ].join('\n');

    const sections = parseSongEditorBody(bodyWithPreSection);
    expect(sections).toHaveLength(3);
    expect(sections[0]).toMatchObject({
      name: '',
      kind: 'info',
      lines: [
        { type: 'lyrics', text: 'Capo 2, strum softly' },
        { type: 'chords', chords: [{ chord: 'Am', position: 0 }, { chord: 'G', position: 8 }] },
        { type: 'lyrics', text: 'Opening chord feel' },
      ],
    });
    expect(sections[1].name).toBe('Intro');
    expect(sections[1].kind).toBeUndefined();
    expect(sections[2].name).toBe('Verse 1');

    // Leading blank lines before the first section do not create an empty info block.
    const leadingBlanks = parseSongEditorBody('\n\n[Intro]\nAm   G');
    expect(leadingBlanks).toHaveLength(1);
    expect(leadingBlanks[0].name).toBe('Intro');
    expect(leadingBlanks[0].kind).toBeUndefined();

    // Pre-section text before a freshly added empty [Intro] header stays an info block.
    const beforeEmptyHeader = parseSongEditorBody('Play gently\n\n[Intro]');
    expect(beforeEmptyHeader).toHaveLength(1);
    expect(beforeEmptyHeader[0]).toMatchObject({ name: '', kind: 'info' });

    // Songs with no [Section] headers remain unchanged as a Verse section.
    const noSections = parseSongEditorBody('Am   G\nJust lyrics without headers');
    expect(noSections).toHaveLength(1);
    expect(noSections[0].name).toBe('Verse');
    expect(noSections[0].kind).toBeUndefined();

    // Editor preview renders pre-section content collapsed by default inside <details>, with info styling and clickable chords.
    const previewMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        initialDraft: { ...EMPTY_SONG_DRAFT, title: 'Campfire', body: bodyWithPreSection },
        onSongCreated: () => undefined,
      }),
    );
    expect(previewMarkup).toContain('class="song-section song-section--info" aria-label="Song info"');
    expect(previewMarkup).toContain('<details class="song-info-details">');
    expect(previewMarkup).not.toContain('<details class="song-info-details" open');
    expect(previewMarkup).toContain('<summary class="song-info-summary">');
    expect(previewMarkup).toContain('Capo 2, strum softly');
    expect(previewMarkup).toContain('>Am</button>');
    expect(previewMarkup).toContain('>G</button>');
    expect(previewMarkup).not.toContain('<span>Verse</span>');
    expect(previewMarkup).toContain('<span>Intro</span>');
    expect(previewMarkup).toContain('<span>Verse 1</span>');

    // SongPage reader matches editor preview identically for the same parsed song.
    const readerSong = buildPreviewSong({ ...EMPTY_SONG_DRAFT, title: 'Campfire', body: bodyWithPreSection });
    const readerMarkup = renderSongPageMarkup(readerSong);
    expect(readerMarkup).toContain('class="song-section song-section--info" aria-label="Song info"');
    expect(readerMarkup).toContain('<details class="song-info-details">');
    expect(readerMarkup).not.toContain('<details class="song-info-details" open');
    expect(readerMarkup).toContain('<summary class="song-info-summary">');
    expect(readerMarkup).toContain('Capo 2, strum softly');
    expect(readerMarkup).toContain('>Am</button>');
    expect(readerMarkup).toContain('>G</button>');
    expect(readerMarkup).not.toContain('<span>Verse</span>');
    expect(readerMarkup).toContain('<span>Intro</span>');
    expect(readerMarkup).toContain('<span>Verse 1</span>');

    // Sectionless songs continue to render as Verse in both preview and reader.
    const plainSong = buildPreviewSong({ ...EMPTY_SONG_DRAFT, title: 'Plain', body: 'Am   G\nHello' });
    const plainReaderMarkup = renderSongPageMarkup(plainSong);
    expect(plainReaderMarkup).toContain('class="song-section song-section--verse"');
    expect(plainReaderMarkup).toContain('<span>Verse</span>');
    expect(plainReaderMarkup).not.toContain('song-section--info');

    // Catalog songs with unlabeled pre-section lines (name: '') before named sections benefit from the same info styling.
    const catalogPreSectionSong: Song = {
      id: 'catalog-pre-1',
      title: 'Catalog Tune',
      artist: 'The Band',
      raw_content: 'Standard tuning, Capo 2\n[Verse 1]\n[ch]Em[/ch]\nFirst line',
      sections: [
        {
          name: '',
          lines: [
            { type: 'lyrics', text: 'Standard tuning, Capo 2' },
            { type: 'chords', chords: [{ chord: 'Em', position: 0 }] },
          ],
        },
        {
          name: 'Verse 1',
          lines: [
            { type: 'chords', chords: [{ chord: 'Em', position: 0 }] },
            { type: 'lyrics', text: 'First line' },
          ],
        },
      ],
    };
    const catalogReaderMarkup = renderSongPageMarkup(catalogPreSectionSong);
    expect(catalogReaderMarkup).toContain('class="song-section song-section--info" aria-label="Song info"');
    expect(catalogReaderMarkup).toContain('Standard tuning, Capo 2');
    expect(catalogReaderMarkup).toContain('<span>Verse 1</span>');

    // Catalog songs with a single unlabeled section (no section headers) do not get info styling.
    const catalogSectionless: Song = {
      id: 'catalog-plain-1',
      title: 'Plain Catalog',
      artist: 'The Band',
      sections: [{ name: '', lines: [{ type: 'lyrics', text: 'Just lyrics' }] }],
    };
    const catalogSectionlessMarkup = renderSongPageMarkup(catalogSectionless);
    expect(catalogSectionlessMarkup).not.toContain('song-section--info');
    expect(catalogSectionlessMarkup).toContain('Just lyrics');

    // Round-trip Edit my version preserves pre-section info without inserting a bogus [] or [Verse] header.
    const reconstructed = editorBodyFromSong(catalogPreSectionSong);
    expect(reconstructed).toBe('Standard tuning, Capo 2\nEm\n\n[Verse 1]\nEm\nFirst line');
    expect(reconstructed).not.toContain('[]');
    expect(reconstructed).not.toContain('[Verse]');

    const personalDraft = draftFromSong(catalogPreSectionSong);
    const savedPersonal = buildPersonalVersionSong(catalogPreSectionSong, personalDraft);
    expect(savedPersonal.raw_content).toBe(reconstructed);
    expect(savedPersonal.sections?.[0]).toMatchObject({ name: '', kind: 'info' });
    expect(savedPersonal.sections?.[1]?.name).toBe('Verse 1');
    // Reopening from either raw_content or sections-only preserves the pre-section text identically.
    expect(editorBodyFromSong(savedPersonal)).toBe(reconstructed);
    expect(editorBodyFromSong({ ...savedPersonal, raw_content: undefined })).toBe(reconstructed);

    // Fallback inline personal editor utilities also round-trip pre-section info cleanly.
    const fallbackText = editableSongText({ ...savedPersonal, raw_content: undefined });
    expect(fallbackText).not.toContain('[]');
    const fallbackSections = sectionsFromPersonalText(reconstructed);
    expect(fallbackSections[0]).toMatchObject({ name: '', kind: 'info' });
    expect(fallbackSections[1]?.name).toBe('Verse 1');

    // Shared Ember CSS styles .song-section--info distinctly with muted text.
    expect(emberCssSource).toContain('.song-section--info');
    expect(emberCssSource).toContain('color: var(--muted)');

    // Cached catalog song whose stored sections started at [Intro] still renders leading info muted and keeps it in editor reconstruction.
    const cachedCatalogWithLeadingRawInfo: Song = {
      id: 'catalog-intro-preamble-1',
      title: 'Hallelujah',
      artist: 'Jeff Buckley',
      raw_content: [
        'Capo 5th fret',
        'Fingerpick softly through the verses',
        '',
        '[Intro]',
        '[ch]C[/ch] [ch]Am[/ch]',
        '',
        '[Verse 1]',
        '[ch]C[/ch]                [ch]Am[/ch]',
        'Now I heard there was a secret chord',
      ].join('\n'),
      sections: [
        {
          name: 'Intro',
          lines: [{ type: 'chords', chords: [{ chord: 'C', position: 0 }, { chord: 'Am', position: 2 }] }],
        },
        {
          name: 'Verse 1',
          lines: [
            { type: 'chords', chords: [{ chord: 'C', position: 0 }, { chord: 'Am', position: 17 }] },
            { type: 'lyrics', text: 'Now I heard there was a secret chord' },
          ],
        },
      ],
    };
    const recoveredCatalogMarkup = renderSongPageMarkup(cachedCatalogWithLeadingRawInfo);
    expect(recoveredCatalogMarkup).toContain('class="song-section song-section--info" aria-label="Song info"');
    expect(recoveredCatalogMarkup).toContain('Capo 5th fret');
    expect(recoveredCatalogMarkup).toContain('Fingerpick softly through the verses');
    expect(recoveredCatalogMarkup).toContain('<span>Intro</span>');
    expect(editorBodyFromSong(cachedCatalogWithLeadingRawInfo)).toContain(
      'Capo 5th fret\nFingerpick softly through the verses\n\n[Intro]',
    );

    // Saved editor song whose leading info section was previously coerced to Verse still renders muted info.
    const coercedSavedEditorSong: Song = {
      id: 'user-leading-info-1',
      title: 'Leading Note Song',
      artist: 'Original',
      user_owned: true,
      raw_content: 'Strum gently in 6/8\n\n[Intro]\nAm  G',
      sections: [
        { name: 'Verse', lines: [{ type: 'lyrics', text: 'Strum gently in 6/8' }] },
        { name: 'Intro', lines: [{ type: 'chords', chords: [{ chord: 'Am', position: 0 }, { chord: 'G', position: 4 }] }] },
      ],
    };
    const coercedEditorMarkup = renderSongPageMarkup(coercedSavedEditorSong);
    expect(coercedEditorMarkup).toContain('class="song-section song-section--info" aria-label="Song info"');
    expect(coercedEditorMarkup).toContain('Strum gently in 6/8');
    expect(coercedEditorMarkup).not.toContain('<span>Verse</span>');
    expect(coercedEditorMarkup).toContain('<span>Intro</span>');
  });

  it('round-trips per-section -> and <- direction markers, cycles at cursor, and renders arrows when differing from song direction', () => {
    const hebrewCatalogSong: Song = {
      id: 'tab4u-241',
      title: 'אקדח',
      artist: 'אביתר בנאי',
      source_url: 'https://www.tab4u.com/tabs/songs/241_song.html',
      source_font: 'cousine',
      sections: [
        {
          name: 'פתיחה',
          ltr: true,
          lines: [
            { type: 'chords', chords: [{ chord: 'Am', position: 0 }, { chord: 'G', position: 4 }] },
          ],
        },
        {
          name: 'בית',
          lines: [
            { type: 'chords', chords: [{ chord: 'Am', position: 0 }] },
            { type: 'lyrics', text: 'מילים לשיר בעברית' },
          ],
        },
        {
          name: 'מעבר',
          ltr: true,
          lines: [
            { type: 'chords', chords: [{ chord: 'F', position: 0 }, { chord: 'E', position: 4 }] },
          ],
        },
      ],
    };

    // Opening in Edit my version automatically emits `[Section ->]` for existing `ltr: true` sections.
    const reconstructed = editorBodyFromSong(hebrewCatalogSong);
    expect(reconstructed).toBe('[פתיחה ->]\nAm  G\n\n[בית]\nAm\nמילים לשיר בעברית\n\n[מעבר ->]\nF   E');

    // Editing and saving personal version preserves `direction: 'ltr'` and legacy `ltr: true` on marked sections only.
    const personalDraft = draftFromSong(hebrewCatalogSong);
    const editedDraft: SongDraft = {
      ...personalDraft,
      body: personalDraft.body.replace('Am  G', 'Am  G  F'),
    };
    const savedPersonal = buildPersonalVersionSong(hebrewCatalogSong, editedDraft);
    expect(savedPersonal.sections?.[0]).toMatchObject({ name: 'פתיחה', direction: 'ltr', ltr: true });
    expect(savedPersonal.sections?.[1]).toMatchObject({ name: 'בית' });
    expect(savedPersonal.sections?.[1]?.direction).toBeUndefined();
    expect(savedPersonal.sections?.[1]?.ltr).toBeUndefined();
    expect(savedPersonal.sections?.[2]).toMatchObject({ name: 'מעבר', direction: 'ltr', ltr: true });
    expect(editorBodyFromSong(savedPersonal)).toBe(editedDraft.body);

    // Round-trips explicit `[Section <-]` (RTL) alongside `[Section ->]` (LTR).
    const mixedRtlSong: Song = {
      id: 'english-mixed-1',
      title: 'Mixed Direction Song',
      artist: 'Artist',
      sections: [
        {
          name: 'Intro',
          direction: 'ltr',
          ltr: true,
          lines: [{ type: 'chords', chords: [{ chord: 'C', position: 0 }, { chord: 'G', position: 4 }] }],
        },
        {
          name: 'Bridge',
          direction: 'rtl',
          lines: [
            { type: 'chords', chords: [{ chord: 'Am', position: 0 }, { chord: 'F', position: 4 }] },
            { type: 'lyrics', text: 'English lyrics here' },
          ],
        },
      ],
    };
    const mixedBody = editorBodyFromSong(mixedRtlSong);
    expect(mixedBody).toBe('[Intro ->]\nC   G\n\n[Bridge <-]\nAm  F\nEnglish lyrics here');
    const reparsedMixed = parseSongEditorBody(mixedBody);
    expect(reparsedMixed[0]).toMatchObject({ name: 'Intro', direction: 'ltr', ltr: true });
    expect(reparsedMixed[1]).toMatchObject({ name: 'Bridge', direction: 'rtl' });
    expect(reparsedMixed[1]?.ltr).toBeUndefined();

    // Restores missing ` ->` and ` <-` markers from `sections` when legacy `raw_content` lacks them.
    const legacyRawWithLtrSections: Song = {
      ...savedPersonal,
      raw_content: '[פתיחה]\nAm  G  F\n\n[בית]\nAm\nמילים לשיר בעברית\n\n[מעבר]\nF   E',
    };
    expect(editorBodyFromSong(legacyRawWithLtrSections)).toBe(editedDraft.body);
    const legacyRawWithRtlSections: Song = {
      ...mixedRtlSong,
      raw_content: '[Intro]\nC   G\n\n[Bridge]\nAm  F\nEnglish lyrics here',
    };
    expect(editorBodyFromSong(legacyRawWithRtlSections)).toBe(mixedBody);

    // Parses canonical `->`/`<-`, reversed `>-`/`-<`, legacy `>`/`<`, and unicode arrows while ignoring bare markers.
    const parsed = parseSongEditorBody(
      '[Intro ->]\nAm  G\n\n[Bridge <-]\nDm  A\n\n[פתיחה >-]\nEm  D\n\n[סיום -<]\nG   Em\n\n[Legacy Ltr >]\nC   G\n\n[Legacy Rtl <]\nF   G\n\n[מעבר →]\nF   E\n\n[סיום ←]\nE   Am\n\n[->]\n[<-]\n[>-]\n[-<]\nPlain line',
    );
    expect(parsed[0]).toMatchObject({ name: 'Intro', direction: 'ltr', ltr: true });
    expect(parsed[1]).toMatchObject({ name: 'Bridge', direction: 'rtl' });
    expect(parsed[2]).toMatchObject({ name: 'פתיחה', direction: 'ltr', ltr: true });
    expect(parsed[3]).toMatchObject({ name: 'סיום', direction: 'rtl' });
    expect(parsed[4]).toMatchObject({ name: 'Legacy Ltr', direction: 'ltr', ltr: true });
    expect(parsed[5]).toMatchObject({ name: 'Legacy Rtl', direction: 'rtl' });
    expect(parsed[6]).toMatchObject({ name: 'מעבר', direction: 'ltr', ltr: true });
    expect(parsed[7]).toMatchObject({ name: 'סיום', direction: 'rtl' });

    // `insertSectionAtCursor` supports explicit direction options and trailing canonical/reversed/legacy/unicode suffixes.
    expect(insertSectionAtCursor('', 0, 0, 'פתיחה', { direction: 'ltr' }).value).toBe('[פתיחה ->]\n');
    expect(insertSectionAtCursor('', 0, 0, 'Bridge', { direction: 'rtl' }).value).toBe('[Bridge <-]\n');
    expect(insertSectionAtCursor('', 0, 0, 'פתיחה', { ltr: true }).value).toBe('[פתיחה ->]\n');
    expect(insertSectionAtCursor('', 0, 0, 'Intro ->').value).toBe('[Intro ->]\n');
    expect(insertSectionAtCursor('', 0, 0, 'Intro <-').value).toBe('[Intro <-]\n');
    expect(insertSectionAtCursor('', 0, 0, 'פתיחה >-').value).toBe('[פתיחה ->]\n');
    expect(insertSectionAtCursor('', 0, 0, 'פתיחה -<').value).toBe('[פתיחה <-]\n');
    expect(insertSectionAtCursor('', 0, 0, 'Intro >').value).toBe('[Intro ->]\n');
    expect(insertSectionAtCursor('', 0, 0, 'Intro <').value).toBe('[Intro <-]\n');
    expect(insertSectionAtCursor('', 0, 0, 'Intro →').value).toBe('[Intro ->]\n');
    expect(insertSectionAtCursor('', 0, 0, 'Intro ←').value).toBe('[Intro <-]\n');
    expect(insertSectionAtCursor('', 0, 0, 'Verse').value).toBe('[Verse]\n');

    // `nextSectionDirection` starts with the opposite of the song's direction, flips, then clears.
    expect(nextSectionDirection(undefined, 'rtl')).toBe('ltr');
    expect(nextSectionDirection('ltr', 'rtl')).toBe('rtl');
    expect(nextSectionDirection('rtl', 'rtl')).toBeUndefined();
    expect(nextSectionDirection(undefined, 'ltr')).toBe('rtl');
    expect(nextSectionDirection('rtl', 'ltr')).toBe('ltr');
    expect(nextSectionDirection('ltr', 'ltr')).toBeUndefined();

    // Cycling in an RTL song flips `[פתיחה ->]` -> `[פתיחה <-]` -> `[פתיחה]` -> `[פתיחה ->]` while preserving cursor.
    const body = '[פתיחה ->]\nAm  G\n\n[בית]\nמילים';
    const inIntroPos = body.indexOf('Am');
    expect(getSectionDirectionAtCursor(body, inIntroPos)).toEqual({
      hasSection: true,
      sectionName: 'פתיחה',
      direction: 'ltr',
      ltr: true,
    });
    const flippedToRtl = toggleSectionDirectionAtCursor(body, inIntroPos, inIntroPos, 'rtl');
    expect(flippedToRtl.value).toBe('[פתיחה <-]\nAm  G\n\n[בית]\nמילים');
    expect(flippedToRtl.value.slice(flippedToRtl.selectionStart, flippedToRtl.selectionStart + 2)).toBe('Am');

    const clearedInRtl = toggleSectionDirectionAtCursor(
      flippedToRtl.value,
      flippedToRtl.selectionStart,
      flippedToRtl.selectionEnd,
      'rtl',
    );
    expect(clearedInRtl.value).toBe('[פתיחה]\nAm  G\n\n[בית]\nמילים');
    expect(clearedInRtl.value.slice(clearedInRtl.selectionStart, clearedInRtl.selectionStart + 2)).toBe('Am');

    const backToLtr = toggleSectionDirectionAtCursor(
      clearedInRtl.value,
      clearedInRtl.selectionStart,
      clearedInRtl.selectionEnd,
      'rtl',
    );
    expect(backToLtr.value).toBe('[פתיחה ->]\nAm  G\n\n[בית]\nמילים');
    expect(backToLtr.value.slice(backToLtr.selectionStart, backToLtr.selectionStart + 2)).toBe('Am');

    // Cycling in an LTR song flips `[Verse]` -> `[Verse <-]` -> `[Verse ->]` -> `[Verse]`.
    const ltrBody = '[Verse]\nAm  G\nHello world';
    const helloPos = ltrBody.indexOf('Hello');
    const ltrToRtl = toggleSectionDirectionAtCursor(ltrBody, helloPos, helloPos, 'ltr');
    expect(ltrToRtl.value).toBe('[Verse <-]\nAm  G\nHello world');
    expect(ltrToRtl.value.slice(ltrToRtl.selectionStart, ltrToRtl.selectionStart + 5)).toBe('Hello');

    const ltrToLtr = toggleSectionDirectionAtCursor(ltrToRtl.value, ltrToRtl.selectionStart, ltrToRtl.selectionEnd, 'ltr');
    expect(ltrToLtr.value).toBe('[Verse ->]\nAm  G\nHello world');
    expect(ltrToLtr.value.slice(ltrToLtr.selectionStart, ltrToLtr.selectionStart + 5)).toBe('Hello');

    const ltrCleared = toggleSectionDirectionAtCursor(ltrToLtr.value, ltrToLtr.selectionStart, ltrToLtr.selectionEnd, 'ltr');
    expect(ltrCleared.value).toBe('[Verse]\nAm  G\nHello world');
    expect(ltrCleared.value.slice(ltrCleared.selectionStart, ltrCleared.selectionStart + 5)).toBe('Hello');

    // Legacy `[Intro >]` cycles cleanly to canonical `[Intro <-]`.
    const legacyToggled = toggleSectionDirectionAtCursor('[Intro >]\nAm  G', 10, 10, 'rtl');
    expect(legacyToggled.value).toBe('[Intro <-]\nAm  G');

    // Editor live preview renders arrows only when section direction differs from song direction.
    const editorMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        personalVersionOf: hebrewCatalogSong,
        onSongCreated: () => undefined,
      }),
    );
    expect(editorMarkup.match(/class="song-section-ltr"/g)).toHaveLength(2);
    expect(editorMarkup).not.toContain('class="song-section-rtl"');
    expect(editorMarkup).toContain('class="ltr-arrow"');
    expect(editorMarkup).toContain('aria-label="Read chords left to right"');
    expect(editorMarkup).not.toContain('>LTR<');
    expect(editorMarkup).toContain('Section chord direction for מעבר: left to right');

    // English (LTR) song preview shows RTL arrow for `[Bridge <-]` and hides arrow for `[Intro ->]`.
    const ltrEditorMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        initialDraft: { ...EMPTY_SONG_DRAFT, title: 'Mixed Direction Song', body: mixedBody },
        onSongCreated: () => undefined,
      }),
    );
    expect(ltrEditorMarkup.match(/class="song-section-rtl"/g)).toHaveLength(1);
    expect(ltrEditorMarkup).toContain('class="rtl-arrow"');
    expect(ltrEditorMarkup).toContain('aria-label="Read chords right to left"');
    expect(ltrEditorMarkup).not.toContain('class="song-section-ltr"');
    expect(ltrEditorMarkup).toContain('Section chord direction for Bridge: right to left');

    // Insert-section panel and formatting guide cover both `->` and `<-`.
    expect(createScreenSource).toContain('Read chords left to right ([Section ->])');
    expect(createScreenSource).toContain('Read chords right to left ([Section <-])');
    expect(createScreenSource).toContain('[Intro -&gt;]');
    expect(createScreenSource).toContain('[Bridge &lt;-]');

    // Saved songs render the exact same direction arrows in SongPage reader.
    const readerMarkup = renderSongPageMarkup(savedPersonal);
    expect(readerMarkup.match(/class="song-section-ltr"/g)).toHaveLength(2);
    expect(readerMarkup).not.toContain('>LTR<');

    const mixedReaderMarkup = renderSongPageMarkup(mixedRtlSong);
    expect(mixedReaderMarkup.match(/class="song-section-rtl"/g)).toHaveLength(1);
    expect(mixedReaderMarkup).not.toContain('class="song-section-ltr"');
  });

  it('persists, updates, and promotes drafts locally in demo mode', async () => {
    const store = new Map<string, string>();
    const previousStorage = globalThis.localStorage;
    Object.defineProperty(globalThis, 'localStorage', {
      configurable: true,
      value: {
        getItem: (key: string) => store.get(key) ?? null,
        setItem: (key: string, value: string) => { store.set(key, value); },
        removeItem: (key: string) => { store.delete(key); },
      },
    });
    try {
      const draft = await api.createSong(buildCreateSongInput(
        { ...EMPTY_SONG_DRAFT, title: 'Demo Draft', tuning: 'Drop D', body: 'D\nLine one' },
        'draft',
      ));
      expect(draft.status).toBe('draft');
      expect(draft.user_owned).toBe(true);

      const updated = await api.updateSong(draft.id, buildCreateSongInput(
        { ...EMPTY_SONG_DRAFT, id: draft.id, title: 'Demo Draft v2', tuning: 'DADGAD', body: 'D\nLine two' },
        'draft',
      ));
      expect(updated.id).toBe(draft.id);
      expect(updated.status).toBe('draft');
      expect(updated.title).toBe('Demo Draft v2');

      const published = await api.updateSong(draft.id, buildCreateSongInput(
        { ...EMPTY_SONG_DRAFT, id: draft.id, title: 'Demo Published', tuning: 'DADGAD', body: 'D\nLine two' },
        'published',
      ));
      expect(published.id).toBe(draft.id);
      expect(published.status).toBe('published');
      expect(published.artist).toBe('Original');

      const library = await api.library();
      expect(library.songs.filter((item: Song) => item.id === draft.id)).toHaveLength(1);
      expect(library.songs.find((item: Song) => item.id === draft.id)?.status).toBe('published');
    } finally {
      if (previousStorage === undefined) {
        delete (globalThis as { localStorage?: Storage }).localStorage;
      } else {
        Object.defineProperty(globalThis, 'localStorage', {
          configurable: true,
          value: previousStorage,
        });
      }
    }
  });
});
