import { describe, expect, it } from 'vitest';
import {
  applyTabKeyToEditor,
  buildCreateSongInput,
  buildPreviewSong,
  clearCreateSongDraft,
  CREATE_SONG_DRAFT_KEY,
  EMPTY_SONG_DRAFT,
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
  validateSongDraft,
  type SongDraft,
} from './songEditorModel';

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
    const first = insertChordAtCursor(lyric, 6, 6, 'Am', 'above');
    expect(first.value).toBe('      Am\nQuiet night above');
    expect(first.selectionStart).toBe('      Am\n'.length + 6);

    const secondCol = '      Am\n'.length + 12;
    const second = insertChordAtCursor(first.value, secondCol, secondCol, 'G', 'above');
    expect(second.value).toBe('      Am    G\nQuiet night above');
  });

  it('inserts chords directly when already on a chord or empty line, and supports inline [C] mode', () => {
    const direct = insertChordAtCursor('Am ', 3, 3, 'G', 'above');
    expect(direct.value).toBe('Am G ');
    expect(direct.selectionStart).toBe(5);

    const inline = insertChordAtCursor('Hello world', 6, 6, 'C', 'inline');
    expect(inline.value).toBe('Hello [C]world');
    expect(inline.selectionStart).toBe(9);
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
