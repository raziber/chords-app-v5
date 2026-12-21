import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { api } from '../api';
import { LibraryScreen } from '../LibraryScreen';
import type { Song } from '../types';
import { CreateSongScreen } from './CreateSongScreen';
import {
  applyTabKeyToEditor,
  buildCreateSongInput,
  buildPreviewSong,
  buildTabBlockTemplate,
  clearCreateSongDraft,
  CREATE_SONG_DRAFT_KEY,
  CUSTOM_TUNING_OPTION,
  draftFromSong,
  draftsEqual,
  EMPTY_SONG_DRAFT,
  EXAMPLE_SONG_BODY,
  findTuningPreset,
  insertChordAtCursor,
  insertSectionAtCursor,
  insertTabBlockAtCursor,
  isChordToken,
  isDraftEmpty,
  loadCreateSongDraft,
  parseInlineChordLine,
  parseSongEditorBody,
  saveCreateSongDraft,
  SIX_STRING_TAB_TEMPLATE,
  TUNING_PRESETS,
  validateSongDraft,
  type SongDraft,
} from './songEditorModel';

const createScreenSource: string = readFileSync(new URL('./CreateSongScreen.tsx', import.meta.url), 'utf8');
const createCssSource: string = readFileSync(new URL('./create-song.css', import.meta.url), 'utf8');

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
    for (const token of ['C', 'Am', 'F#m7', 'Bbmaj7', 'Dsus4', 'G/B', 'Cadd9', 'Em7b5', 'A7#9', 'C#m7/G#', 'N.C.']) {
      expect(isChordToken(token)).toBe(true);
    }
    for (const word of ['Verse', 'Chorus', 'Bridge', 'Hello', 'Amen', 'Dad', 'Bad', 'Cab']) {
      expect(isChordToken(word)).toBe(false);
    }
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
      capo: '15',
    })).toEqual({
      bpm: 'BPM must be a whole number between 30 and 300.',
      capo: 'Capo must be between 0 and 12.',
    });

    expect(validateSongDraft({
      ...EMPTY_SONG_DRAFT,
      title: 'Song',
      body: 'C\nHello',
      bpm: '110',
      capo: '3',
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

  it('renders Save draft and Publish actions, tuning presets dropdown, and custom tuning input when needed', () => {
    const markup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: true,
        onSongCreated: () => undefined,
      }),
    );

    expect(markup).toContain('>Save draft<');
    expect(markup).toContain('>Publish<');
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

    // Signed-out state keeps Save draft available for local drafts and shows sign-in notice for publishing.
    const signedOutMarkup = renderToStaticMarkup(
      createElement(CreateSongScreen, {
        signedIn: false,
        onSongCreated: () => undefined,
      }),
    );
    expect(signedOutMarkup).toContain('>Save draft<');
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
    expect(markup).toContain('>Published<');
    expect(markup).toContain('meta-badge is-draft">Draft<');
    expect(markup).toContain('Rough Idea');
    expect(markup).toContain('Finished Song');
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
