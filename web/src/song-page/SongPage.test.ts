import { describe, expect, it, vi } from 'vitest';
import { createElement, isValidElement, type ReactElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SongPage, songMenuMode } from './SongPage';
import { readerLayoutWidth } from './SongLines';
import { SongHeader, SongFontSizeControl } from './SongHeader';
import { ShapeModal } from './ChordShapeModal';
import { PersonalVersionTools } from './PersonalVersionTools';
import { createOptimisticLikeController } from './optimisticLike';
import { chordDisplayOffsets, chordShapeDisplay, editableSongText, embeddedShapesForChord, instrumentForSong, safeSourceLink, safeUltimateGuitarUrl, sectionsFromPersonalText, songDirection, wrapChordedLine } from './songPageUtils';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';

const songPageCss = readFileSync(new URL('./song-page.css', import.meta.url), 'utf8');
const emberCss = readFileSync(new URL('../ember.css', import.meta.url), 'utf8');
const songPageSource = readFileSync(new URL('./SongPage.tsx', import.meta.url), 'utf8');
const personalToolsSource = readFileSync(new URL('./PersonalVersionTools.tsx', import.meta.url), 'utf8');
import type { ChordShape } from '../types';

describe('safeUltimateGuitarUrl', () => {
  it('only returns HTTPS Ultimate Guitar source URLs', () => {
    expect(safeUltimateGuitarUrl('https://tabs.ultimate-guitar.com/tab/example-123')).toBe('https://tabs.ultimate-guitar.com/tab/example-123');
    expect(safeUltimateGuitarUrl('http://ultimate-guitar.com/tab/example')).toBeUndefined();
    expect(safeUltimateGuitarUrl('https://evil.example/?ultimate-guitar.com')).toBeUndefined();
  });
});

describe('safeSourceLink', () => {
  it('labels safe provider links without changing the reader experience', () => {
    expect(safeSourceLink('https://www.tab4u.com/tabs/songs/241_song.html')).toEqual({ url: 'https://www.tab4u.com/tabs/songs/241_song.html', label: 'Tab4U' });
    expect(safeSourceLink('https://evil.example/tabs/songs/241_song.html')).toBeUndefined();
  });
});

describe('song instrument', () => {
  it('recognizes ukulele and bass metadata and defaults other songs to guitar', () => {
    expect(instrumentForSong({ type: 'Ukulele Chords' })).toBe('ukulele');
    expect(instrumentForSong({ source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-bass-123' })).toBe('bass');
    expect(instrumentForSong({ type: 'Chords' })).toBe('guitar');
  });
});

describe('songDirection', () => {
  it('detects Hebrew songs as RTL and English songs as LTR', () => {
    expect(songDirection({ id: '1', title: 'אקדח', artist: 'אביתר בנאי', sections: [{ name: 'בית', lines: [{ type: 'lyrics', text: 'מילים לשיר' }] }] })).toBe('rtl');
    expect(songDirection({ id: '2', title: 'Song', artist: 'Artist', sections: [{ name: 'Verse', lines: [{ type: 'lyrics', text: 'English lyrics' }] }] })).toBe('ltr');
    // Default placeholder title/artist ("Untitled song", "Original") must not override Hebrew content.
    expect(songDirection({ id: '3', title: 'שיר', artist: 'Original', sections: [{ name: 'בית', lines: [{ type: 'lyrics', text: 'שלום' }] }] })).toBe('rtl');
    expect(songDirection({ id: '4', title: 'Untitled song', artist: 'Original', sections: [{ name: 'פתיחה', lines: [{ type: 'chords', chords: [{ chord: 'Am', position: 0 }] }] }] })).toBe('rtl');
  });
});

describe('personal song text', () => {
  it('keeps chord positions and section labels when converting edited text to reader lines', () => {
    expect(sectionsFromPersonalText('[Verse]\nAm7       F\nWords here\n\n[Chorus]\nC  G\nSing')).toEqual([
      { name: 'Verse', lines: [{ type: 'chords', chords: [{ chord: 'Am7', position: 0 }, { chord: 'F', position: 10 }] }, { type: 'lyrics', text: 'Words here' }, { type: 'empty' }] },
      { name: 'Chorus', lines: [{ type: 'chords', chords: [{ chord: 'C', position: 0 }, { chord: 'G', position: 3 }] }, { type: 'lyrics', text: 'Sing' }] },
    ]);
    const tabSection = sectionsFromPersonalText('[Intro]\ne|---0-------|\nB|---1-------|\nG|---0-------|\nD|---2-------|\nA|---3-------|\nE|-----------|')[0];
    expect(tabSection.lines[0].type).toBe('tab');
    expect(tabSection.lines[0].staff?.strings).toHaveLength(6);

    const directionalSections = sectionsFromPersonalText('[פתיחה ->]\nAm  G\n\n[בית <-]\nC  G\nמילים\n\n[גשר >]\nDm  E');
    expect(directionalSections[0]).toMatchObject({ name: 'פתיחה', direction: 'ltr', ltr: true });
    expect(directionalSections[1]).toMatchObject({ name: 'בית', direction: 'rtl' });
    expect(directionalSections[1].ltr).toBeUndefined();
    expect(directionalSections[2]).toMatchObject({ name: 'גשר', direction: 'ltr', ltr: true });

    const serialized = editableSongText({
      id: 'he-1',
      title: 'שיר',
      artist: 'אמן',
      sections: directionalSections,
    });
    expect(serialized).toContain('[פתיחה ->]');
    expect(serialized).toContain('[בית <-]');
    expect(serialized).toContain('[גשר ->]');

    const halfDimSections = sectionsFromPersonalText('[Verse]\nF#m7-5   F#ø7   C°7   C+   CmMaj7\nDo not go gentle');
    expect(halfDimSections[0].lines).toEqual([
      {
        type: 'chords',
        chords: [
          { chord: 'F#m7-5', position: 0 },
          { chord: 'F#ø7', position: 9 },
          { chord: 'C°7', position: 16 },
          { chord: 'C+', position: 22 },
          { chord: 'CmMaj7', position: 27 },
        ],
      },
      { type: 'lyrics', text: 'Do not go gentle' },
    ]);
  });
});

describe('chordDisplayOffsets', () => {
  it('mirrors chord order for RTL lines while preserving LTR order', () => {
    const chords = [{ chord: 'Gm', position: 0 }, { chord: 'F', position: 3 }, { chord: 'D', position: 5 }];
    expect(chordDisplayOffsets(chords, ['Gm', 'F', 'D'], false)).toEqual([0, 3, 5]);
    expect(chordDisplayOffsets(chords, ['Gm', 'F', 'D'], true)).toEqual([4, 2, 0]);
  });

  it('keeps transposed chord names from overlapping after mirroring', () => {
    const chords = [{ chord: 'C', position: 0 }, { chord: 'D', position: 2 }];
    expect(chordDisplayOffsets(chords, ['C#m', 'D#m'], true)).toEqual([4, 0]);
  });
});

describe('wrapChordedLine', () => {
  it('wraps lyrics and carries each chord to the row containing its lyric position', () => {
    expect(wrapChordedLine([{ chord: 'C', position: 1 }, { chord: 'G', position: 7 }], ['C', 'G'], 'abcdefghij', 5, false)).toEqual([
      { lyrics: 'abcde', chords: [{ chord: 'C', source: 'C', position: 1 }] },
      { lyrics: 'fghij', chords: [{ chord: 'G', source: 'G', position: 2 }] },
    ]);
  });

  it('mirrors chord placement within wrapped RTL rows', () => {
    expect(wrapChordedLine([{ chord: 'C', position: 1 }, { chord: 'G', position: 7 }], ['C', 'G'], 'abcdefghij', 5, true)).toEqual([
      { lyrics: 'abcde', chords: [{ chord: 'C', source: 'C', position: 3 }] },
      { lyrics: 'fghij', chords: [{ chord: 'G', source: 'G', position: 2 }] },
    ]);
  });
});

describe('embeddedShapesForChord', () => {
  it('uses the shape for the transposed chord instead of the original chord', () => {
    const cShape = { frets: [-1, 3, 2, 0, 1, 0] } as ChordShape;
    const dShape = { frets: [-1, -1, 0, 2, 3, 2] } as ChordShape;
    const shapes = { C: [cShape], D: [dShape] };

    expect(embeddedShapesForChord(shapes, 'C', 2)).toEqual([dShape]);
  });

  it('does not reuse an original embedded shape when the transposed shape is absent', () => {
    const cShape = { frets: [-1, 3, 2, 0, 1, 0] } as ChordShape;

    expect(embeddedShapesForChord({ C: [cShape] }, 'C', 2)).toEqual([]);
  });

  it('resolves half-diminished and variant spellings against canonical embedded shapes', () => {
    const fSharpHalfDim = { frets: [2, 3, 2, 2, -1, 2] } as ChordShape;
    const gHalfDim = { frets: [3, 4, 3, 3, -1, 3] } as ChordShape;
    const shapes = { 'F#m7b5': [fSharpHalfDim], Gm7b5: [gHalfDim] };

    expect(embeddedShapesForChord(shapes, 'F#m7-5', 0)).toEqual([fSharpHalfDim]);
    expect(embeddedShapesForChord(shapes, 'F#m7♭5', 0)).toEqual([fSharpHalfDim]);
    expect(embeddedShapesForChord(shapes, 'F#ø7', 0)).toEqual([fSharpHalfDim]);
    expect(embeddedShapesForChord(shapes, 'F#ø', 0)).toEqual([fSharpHalfDim]);
    expect(embeddedShapesForChord(shapes, 'F#m7-5', 1)).toEqual([gHalfDim]);
    expect(embeddedShapesForChord(shapes, 'F#ø7', 1)).toEqual([gHalfDim]);
  });
});

describe('chordShapeDisplay', () => {
  it('preserves a ukulele shape as four strings', () => {
    expect(chordShapeDisplay({ frets: [0, 2, 3, 2] }).frets).toEqual([2, 3, 2, 0]);
  });

  it('maps high-position frets, fingers, and barres like the native reference', () => {
    const display = chordShapeDisplay({
      frets: [-1, 6, 5, 5, 7, -1],
      fingers: [0, 2, 1, 1, 3, 0],
      fret: 5,
      list_capos: [{ fret: 5, startString: 2, lastString: 3 }],
    });

    expect(display.frets).toEqual([-1, 3, 1, 1, 2, -1]);
    expect(display.fingers).toEqual([0, 3, 1, 1, 2, 0]);
    expect(display.baseFret).toBe(5);
    expect(display.fretCount).toBe(5);
    expect(display.barres).toEqual([{ fret: 1, startString: 2, endString: 3 }]);
  });
});

describe('chord shape navigation', () => {
  it('shows navigation and the current shape number when multiple shapes are available', () => {
    const markup = renderToStaticMarkup(createElement(ShapeModal, {
      title: 'C',
      shapes: [{ frets: [-1, 3, 2, 0, 1, 0] }, { frets: [-1, 3, 2, 0, 0, 0] }],
      index: 0,
      select: () => undefined,
      close: () => undefined,
    }));

    expect(markup).toContain('aria-label="Previous shape"');
    expect(markup).toContain('aria-label="Next shape"');
    expect(markup).toContain('1 / 2');
  });

  it('omits duplicate chord name subtitle when shape name is missing or matches the chord title', () => {
    const noNameMarkup = renderToStaticMarkup(createElement(ShapeModal, {
      title: 'Am',
      shapes: [{ frets: [0, 1, 2, 2, 0, -1] }],
      index: 0,
      select: () => undefined,
      close: () => undefined,
    }));
    expect(noNameMarkup).toContain('<h2>Am</h2>');
    expect(noNameMarkup).not.toContain('chord-full-name');

    const matchingNameMarkup = renderToStaticMarkup(createElement(ShapeModal, {
      title: 'Am',
      shapes: [{ name: ' am ', frets: [0, 1, 2, 2, 0, -1] }],
      index: 0,
      select: () => undefined,
      close: () => undefined,
    }));
    expect(matchingNameMarkup).toContain('<h2>Am</h2>');
    expect(matchingNameMarkup).not.toContain('chord-full-name');

    const distinctNameMarkup = renderToStaticMarkup(createElement(ShapeModal, {
      title: 'Am',
      shapes: [{ name: 'A minor', frets: [0, 1, 2, 2, 0, -1] }],
      index: 0,
      select: () => undefined,
      close: () => undefined,
    }));
    expect(distinctNameMarkup).toContain('<h2>Am</h2>');
    expect(distinctNameMarkup).toContain('<small class="chord-full-name">A minor</small>');
  });
});

describe('reader display sizing', () => {
  it('applies independent lyric and chord sizes to the song sheet', () => {
    const markup = renderToStaticMarkup(createElement(SongPage, {
      song: { id: '1', title: 'Song', artist: 'Artist', sections: [{ name: 'Verse', lines: [{ type: 'lyrics', text: 'Words' }, { type: 'chords', chords: [{ chord: 'C', position: 0 }] }] }] },
      originalSong: { id: '1', title: 'Song', artist: 'Artist' },
      library: { playlists: [], items: [] },
      songFont: 'roboto-mono',
      headingFont: 'inter',
      displayPreferences: { lyrics: 18, chords: 22, heading: 14, chordGap: 10, lineGap: 22, headingGap: 8, sectionEnd: 40 },
      queue: { songs: [], currentIndex: -1, source: '', history: [], fallbackSongs: [] },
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
    }));

    expect(markup).toContain('--lyrics-font-size:18px');
    expect(markup).toContain('--chord-font-size:22px');
    expect(markup).toContain('--chord-lyric-gap:10px');
    expect(markup).toContain('--line-gap:22px');
    expect(markup).toContain('--heading-gap:8px');
    expect(markup).toContain('--section-end-gap:40px');
    expect(markup).toContain('--heading-font-size:14px');
    expect(markup).toContain('--heading-font-family:&#x27;Inter&#x27;, Arial, sans-serif');
    expect(markup).toMatch(/<h1[^>]*>Song<\/h1>[\s\S]*class="song-page-artist"[^>]*>Artist<\/button>/);
    expect(markup).toMatch(/class="song-page-recommendations"[\s\S]*More from Artist[\s\S]*More like this/);
    expect(markup).not.toContain('Personal version</summary>');
    expect(markup).toMatch(/class="song-page-hero-actions".*aria-label="Actions for Song"/);
    expect(markup).toMatch(/aria-haspopup="dialog" aria-expanded="false"[^>]*>100 BPM<\/button>/);
    expect(markup).not.toContain('id="song-metronome"');
    expect(markup).not.toContain('has-metronome-panel');
    expect(markup).not.toContain('class="metronome"');
    expect(markup).toContain('aria-label="Transpose"');
    expect(markup).toContain('aria-label="Transpose down"');
    expect(markup).toContain('aria-label="Transpose 0 semitones"');
    expect(markup).toContain('aria-label="Transpose up"');
    expect(markup).not.toContain('Use original shapes');
    expect(markup).toMatch(/<button[^>]*class="transpose-key"[^>]*aria-label="Transpose 0 semitones"[^>]*><output aria-label="Transpose 0 semitones">0<\/output><\/button>/);
    expect(markup).not.toContain('aria-label="Back"');
    expect(markup).not.toContain('song-page-back');
    expect(markup).not.toContain('song-page-header-title');
    expect(markup).not.toContain('Decrease font size');
    expect(markup).not.toContain('Increase font size');
    expect(markup).not.toContain('aria-label="Previous song"');
    expect(markup).not.toContain('aria-label="Next song"');
    expect(markup).not.toContain('Reset transpose');
    expect(markup).not.toContain('Capo Off');
    expect(markup).not.toContain('↺');
  });

  it('draws stored ASCII tablature as an SVG staff', () => {
    const markup = renderToStaticMarkup(createElement(SongPage, {
      song: {
        id: 'tab-1',
        title: 'Sweet Child O Mine',
        artist: 'Guns N\' Roses',
        sections: [{
          name: 'Intro',
          lines: [{
            type: 'tab',
            lines: [
              'eb|---------------15----14------|',
              'Bb|-----15---------------------|',
              'Gb|---------14-12-----14----14-|',
              'Db|---12-----------------------|',
              'Ab|----------------------------|',
              'Eb|----------------------------|',
            ],
          }],
        }],
      },
      originalSong: { id: 'tab-1', title: 'Sweet Child O Mine', artist: 'Guns N\' Roses' },
      library: { playlists: [], items: [] },
      songFont: 'inter',
      headingFont: 'inter',
      displayPreferences: { lyrics: 16, chords: 16, heading: 12, chordGap: 6, lineGap: 14, headingGap: 12, sectionEnd: 26 },
      queue: { songs: [], currentIndex: -1, source: '', history: [], fallbackSongs: [] },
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
    }));
    expect(markup).toContain('class="tab tab-staff"');
    expect(markup).toContain('<svg');
    expect(markup).toContain('>15<');
    expect(markup).not.toContain('eb|---------------15');
  });
});

describe('personal version menu actions', () => {
  it('offers the personal version actions through the menu and only restores an edited song', () => {
    const original = { id: '1', title: 'Song', artist: 'Artist' };
    const render = (song: typeof original, viewingOriginal = false) => renderToStaticMarkup(createElement(PersonalVersionTools, {
      song, originalSong: original, viewingOriginal, setViewingOriginal: () => undefined,
      onSavePersonal: async () => undefined, onRestoreOriginal: async () => undefined,
      onSubmitCorrection: async () => undefined, renderMenu: actions => actions(() => undefined),
    }));
    const unchanged = render(original);
    expect(unchanged).toContain('Show original');
    expect(unchanged).toContain('Edit my version');
    expect(unchanged).toContain('Submit as correction');
    expect(unchanged).not.toContain('Restore original');
    const edited = render({ ...original }, true);
    expect(edited).toContain('Show my version');
    expect(edited).toContain('Restore original');
    // Edit my version delegates to the full editor when the parent provides it.
    expect(personalToolsSource).toContain('onEditPersonalVersion(song)');
    // Status notices auto-dismiss and clear when the active song changes.
    expect(personalToolsSource).toContain('useTransientNotice(songKey)');
    expect(personalToolsSource).toContain('showMessage("Personal version removed.")');
    // Non-sticky title hero: rail copy for small screens, body-column copy for wide.
    expect(emberCss).toMatch(/\.song-page-hero--body\s*\{\s*display:\s*none;\s*\}/);
    expect(emberCss).toMatch(/\.song-page-rail \.song-page-hero\s*\{\s*display:\s*none;\s*\}/);
    expect(emberCss).toMatch(/\.song-page-hero--body\s*\{\s*display:\s*flex;/);
  });

  it('maximizes song width on narrow screens with minimal edge padding', () => {
    const mobile = songPageCss.slice(songPageCss.lastIndexOf('@media (max-width: 767px)'));
    expect(mobile).toContain('--song-page-padding: 4px');
    expect(mobile).toMatch(/\.song-page-body \{ padding-inline: 4px; \}/);
    expect(mobile).toMatch(/\.sheet section\.song-section \{ padding-inline: 6px 4px; \}/);
    expect(mobile).toMatch(/\.sheet section\.song-section--chorus \{ padding-inline-start: 5px; \}/);
    expect(mobile).not.toContain('overflow-x: auto');
    // ember.css loads after song-page.css and its body rule is more specific,
    // so the winning mobile values must live there too.
    const emberMobile = emberCss.slice(emberCss.indexOf('@media (max-width: 767px)'));
    expect(emberMobile).toMatch(/main:has\(\.song-page-layout\) \.song-page-body \{\s*padding-inline: 4px;/);
    expect(emberMobile).not.toMatch(/\.song-page-body \{\s*padding-inline: 16px;/);
    expect(emberMobile).toMatch(/\.sheet section\.song-section \{\s*padding-inline: 6px 4px;/);
    expect(emberMobile).toMatch(/\.song-strumming-section \{\s*margin-inline: 10px;/);
  });

  it('wraps measured rows with a reserve and never clips lyric glyphs', () => {
    expect(readerLayoutWidth(360)).toBe(350);
    expect(readerLayoutWidth(100)).toBe(96);
    expect(readerLayoutWidth(0)).toBe(1);
    expect(songPageCss).toMatch(/\.chorded-line\{[^}]*overflow-x:visible\}/);
    expect(songPageCss).toMatch(/\.chorded-line pre\{[^}]*overflow:visible/);
    expect(songPageCss).not.toContain('overflow-x:clip');
    expect(songPageCss).toMatch(/\.sheet \.song-lines>pre\{white-space:pre-wrap;overflow-wrap:anywhere\}/);
  });
});

describe('queue history controls', () => {
  it('enables Previous when the queue has a recently played song', () => {
    const markup = renderToStaticMarkup(createElement(SongPage, {
      song: { id: '2', title: 'Current', artist: 'Artist', raw_content: 'Words' },
      originalSong: { id: '2', title: 'Current', artist: 'Artist', raw_content: 'Words' },
      library: { playlists: [], items: [] },
      songFont: 'roboto-mono',
      headingFont: 'inter',
      displayPreferences: { lyrics: 18, chords: 22, heading: 12, chordGap: 6, lineGap: 14, headingGap: 12, sectionEnd: 26 },
      queue: {
        songs: [{ id: '2', title: 'Current', artist: 'Artist' }],
        currentIndex: 0,
        source: 'Playlist',
        history: [{ id: '1', title: 'Previous', artist: 'Artist' }],
        fallbackSongs: [],
      },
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
    }));

    expect(markup).toContain('aria-label="Previous song"');
    expect(markup).toContain('aria-label="Open queue, 1 song"');
    expect(markup).toContain('aria-label="Next song"');
    expect(markup).not.toMatch(/aria-label="Previous song"[^>]*disabled/);
    expect(markup).toMatch(/class="song-page-header-right"[\s\S]*class="queue-controls"/);
    // Queue button sits between Previous and Next and remains visible on mobile viewports.
    expect(markup.indexOf('aria-label="Previous song"')).toBeLessThan(markup.indexOf('class="queue-open-button"'));
    expect(markup.indexOf('class="queue-open-button"')).toBeLessThan(markup.indexOf('aria-label="Next song"'));
    expect(emberCss).not.toMatch(/\.queue-open-button\s*\{\s*display:\s*none;/);
  });

  it('shows persistent queue navigation on the right when upcoming songs exist and omits it when inactive', () => {
    const sharedProps = {
      song: { id: '1', title: 'First', artist: 'Artist', raw_content: 'Words' },
      originalSong: { id: '1', title: 'First', artist: 'Artist', raw_content: 'Words' },
      library: { playlists: [], items: [] },
      songFont: 'roboto-mono' as const,
      headingFont: 'inter' as const,
      displayPreferences: { lyrics: 16, chords: 16, heading: 12, chordGap: 6, lineGap: 14, headingGap: 12, sectionEnd: 26 },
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
    };

    const withNext = renderToStaticMarkup(createElement(SongPage, {
      ...sharedProps,
      queue: {
        songs: [{ id: '1', title: 'First', artist: 'Artist' }, { id: '2', title: 'Second', artist: 'Artist' }],
        currentIndex: 0,
        source: 'Your queue',
        history: [],
        fallbackSongs: [],
      },
    }));
    expect(withNext).toMatch(/aria-label="Previous song"[^>]*disabled/);
    expect(withNext).not.toMatch(/aria-label="Next song"[^>]*disabled/);
    expect(withNext).toMatch(/class="song-page-header-right"[\s\S]*aria-label="Previous song"[\s\S]*aria-label="Next song"/);

    const singleSongOnly = renderToStaticMarkup(createElement(SongPage, {
      ...sharedProps,
      queue: {
        songs: [{ id: '1', title: 'First', artist: 'Artist' }],
        currentIndex: 0,
        source: 'Your queue',
        history: [],
        fallbackSongs: [],
      },
    }));
    expect(singleSongOnly).not.toContain('class="queue-controls"');
    expect(singleSongOnly).not.toContain('aria-label="Previous song"');
    expect(singleSongOnly).not.toContain('aria-label="Next song"');
  });
});

type HeaderProps = Parameters<typeof SongHeader>[0];
type ElementWithProps = ReactElement<{
  className?: string;
  disabled?: boolean;
  onClick?: () => void;
  children?: ReactNode;
  'aria-label'?: string;
  'aria-haspopup'?: string;
  'aria-expanded'?: boolean;
  'aria-controls'?: string;
}>;

function makeHeaderProps(overrides: Partial<HeaderProps> = {}): HeaderProps {
  return {
    actions: null,
    activeSong: { id: '1', title: 'Song', artist: 'Artist' },
    displayedKey: 'D',
    bpm: 100,
    showMetronome: false,
    setShowMetronome: () => undefined,
    showKeyNotes: false,
    showTuningNotes: false,
    setShowKeyNotes: () => undefined,
    setShowTuningNotes: () => undefined,
    liked: false,
    onToggleLike: () => undefined,
    steps: 2,
    onTranspose: () => undefined,
    ...overrides,
  };
}

function findElements(node: ReactNode, predicate: (element: ElementWithProps) => boolean): ElementWithProps[] {
  const matches: ElementWithProps[] = [];
  const visit = (current: ReactNode) => {
    if (Array.isArray(current)) {
      for (const item of current) visit(item);
      return;
    }
    if (!isValidElement(current)) return;
    const element = current as ElementWithProps;
    if (predicate(element)) matches.push(element);
    visit(element.props.children);
  };
  visit(node);
  return matches;
}

describe('song header transpose and key-notes controls', () => {
  it('renders one always-visible compact transpose pill without back button, title, or inline font size controls', () => {
    const markup = renderToStaticMarkup(createElement(SongHeader, makeHeaderProps()));

    expect(markup).not.toContain('↺');
    expect(markup).not.toContain('Reset transpose');
    expect(markup).not.toContain('aria-label="Back"');
    expect(markup).not.toContain('song-page-back');
    expect(markup).not.toContain('song-page-header-title');
    expect(markup).not.toContain('song-page-mobile-summary');
    expect(markup).not.toContain('song-page-mobile-toolbar');
    expect(markup).not.toContain('A−');
    expect(markup).not.toContain('A+');

    const pills = markup.match(/<div class="transpose-pill"[\s\S]*?<\/div>/g) ?? [];
    expect(pills).toHaveLength(1);
    const pill = pills[0] ?? '';
    expect(pill.match(/<button\b/g)).toHaveLength(3);
    expect(pill).toContain('aria-label="Transpose down"');
    expect(pill).toMatch(/<button[^>]*class="transpose-key"[^>]*aria-expanded="false"[^>]*aria-label="Notes in key D"[^>]*><output aria-label="Transpose \+2 semitones">D<\/output><span class="transpose-steps" aria-hidden="true">\+2<\/span><\/button>/);
    expect(pill).toContain('aria-label="Transpose up"');

    expect(markup).not.toContain('key-meta-pill');
    expect(markup).not.toContain('>Key D<');

    let open = false;
    const onTranspose = vi.fn();
    const setShowKeyNotes = vi.fn((update: boolean | ((prev: boolean) => boolean)) => {
      open = typeof update === 'function' ? update(open) : update;
    });
    const tree = SongHeader(makeHeaderProps({ showKeyNotes: open, setShowKeyNotes, onTranspose }));
    const centerButtons = findElements(tree, (el) => el.type === 'button' && el.props.className === 'transpose-key');
    expect(centerButtons).toHaveLength(1);

    centerButtons[0].props.onClick?.();
    expect(open).toBe(true);
    centerButtons[0].props.onClick?.();
    expect(open).toBe(false);

    const keyChip = findElements(tree, (el) => el.type === 'button' && Boolean(el.props.className?.includes('key-meta-pill')));
    expect(keyChip).toHaveLength(0);
    expect(onTranspose).not.toHaveBeenCalled();
  });

  it('renders the key-notes panel immediately after the header when expanded', () => {
    const markup = renderToStaticMarkup(createElement(SongHeader, makeHeaderProps({ showKeyNotes: true, displayedKey: 'C' })));

    expect(markup).toMatch(/<button[^>]*class="transpose-key"[^>]*aria-expanded="true"[^>]*aria-label="Notes in key C"/);
    expect(markup).toMatch(/<\/header>[\s\S]*class="key-notes song-header-key-notes" aria-label="Notes in C"[\s\S]*<small>Notes in C<\/small><strong>C {2}· {2}D {2}· {2}E {2}· {2}F {2}· {2}G {2}· {2}A {2}· {2}B<\/strong>/);
  });

  it('handles clicks safely when displayedKey is undefined', () => {
    const setShowKeyNotes = vi.fn();
    const onTranspose = vi.fn();
    const props = makeHeaderProps({ displayedKey: undefined, steps: 3, setShowKeyNotes, onTranspose });
    const markup = renderToStaticMarkup(createElement(SongHeader, props));

    expect(markup).not.toContain('Reset transpose');
    expect(markup).not.toContain('song-page-mobile-summary');
    expect(markup).toContain('>+3</output>');
    expect(markup).not.toMatch(/class="transpose-key"[^>]*aria-expanded/);

    const tree = SongHeader(props);
    const centerButtons = findElements(tree, (el) => el.type === 'button' && el.props.className === 'transpose-key');
    expect(centerButtons).toHaveLength(1);
    centerButtons[0].props.onClick?.();
    expect(setShowKeyNotes).not.toHaveBeenCalled();
    expect(onTranspose).not.toHaveBeenCalled();
  });

  it('centers transpose pill buttons, icons, and output on a shared line and keeps controls always visible', () => {
    expect(songPageCss).toContain('.transpose-pill{display:inline-flex;align-items:center;');
    expect(songPageCss).toMatch(/\.transpose-pill button\{[^}]*display:inline-flex;align-items:center;justify-content:center;[^}]*line-height:1/);
    expect(songPageCss).toMatch(/\.transpose-pill button\.transpose-key,\.song-page-header-controls \.transpose-pill button\.transpose-key\{[^}]*width:40px;min-width:40px/);
    expect(songPageCss).toMatch(/\.transpose-pill svg\{[^}]*display:block/);
    expect(songPageCss).toMatch(/\.transpose-pill output\{[^}]*display:inline-flex;align-items:center;justify-content:center;[^}]*width:100%;[^}]*white-space:nowrap;[^}]*line-height:1;text-align:center/);
    expect(songPageCss).toMatch(/\.key-notes\.song-header-key-notes\{[^}]*position:sticky;/);
    expect(songPageCss).not.toContain('.song-page-back');
    expect(emberCss).toMatch(/\.song-page-header-controls\s*\{\s*display:\s*flex;/);
    expect(emberCss).toMatch(/\.song-page-header-controls \.transpose-pill button\.transpose-key\s*\{[^}]*width:\s*38px;[^}]*min-width:\s*38px;/);
    expect(emberCss).not.toContain('.song-page-back');
    expect(emberCss).not.toContain('.song-page-mobile-summary');
    expect(emberCss).not.toContain('.song-page-mobile-toolbar');
  });

  it('toggles the metronome from the BPM chip with synced tempo and presentation-appropriate ARIA', () => {
    const mobileClosed = renderToStaticMarkup(createElement(SongHeader, makeHeaderProps({ bpm: 128, showMetronome: false, metronomePresentation: 'modal' })));
    expect(mobileClosed.match(/aria-label="Metronome, 128 BPM" aria-haspopup="dialog" aria-expanded="false">128 BPM<\/button>/g)).toHaveLength(1);
    expect(mobileClosed).not.toContain('aria-controls="song-metronome"');

    const mobileOpen = renderToStaticMarkup(createElement(SongHeader, makeHeaderProps({ bpm: 128, showMetronome: true, metronomePresentation: 'modal' })));
    expect(mobileOpen.match(/aria-label="Metronome, 128 BPM" aria-haspopup="dialog" aria-expanded="true" aria-controls="song-metronome">128 BPM<\/button>/g)).toHaveLength(1);

    const desktopClosed = renderToStaticMarkup(createElement(SongHeader, makeHeaderProps({ bpm: 128, showMetronome: false, metronomePresentation: 'panel' })));
    expect(desktopClosed.match(/class="[^"]*metronome-trigger" aria-label="Metronome, 128 BPM" aria-expanded="false">128 BPM<\/button>/g)).toHaveLength(1);
    expect(desktopClosed).not.toContain('aria-haspopup="dialog"');
    expect(desktopClosed).not.toContain('aria-controls="song-metronome"');

    const desktopOpen = renderToStaticMarkup(createElement(SongHeader, makeHeaderProps({ bpm: 128, showMetronome: true, metronomePresentation: 'panel' })));
    expect(desktopOpen.match(/class="[^"]*metronome-trigger" aria-label="Metronome, 128 BPM" aria-expanded="true" aria-controls="song-metronome">128 BPM<\/button>/g)).toHaveLength(1);
    expect(desktopOpen).not.toContain('aria-haspopup="dialog"');

    const railClosed = renderToStaticMarkup(createElement(SongHeader, makeHeaderProps({ bpm: 128, showMetronome: false, metronomePresentation: 'rail' })));
    expect(railClosed.match(/class="[^"]*metronome-trigger" aria-label="Metronome, 128 BPM" aria-expanded="false">128 BPM<\/button>/g)).toHaveLength(1);
    expect(railClosed).not.toContain('aria-haspopup="dialog"');
    expect(railClosed).not.toContain('aria-controls="song-metronome"');

    const railOpen = renderToStaticMarkup(createElement(SongHeader, makeHeaderProps({ bpm: 128, showMetronome: true, metronomePresentation: 'rail' })));
    expect(railOpen.match(/class="[^"]*metronome-trigger" aria-label="Metronome, 128 BPM" aria-expanded="true" aria-controls="song-metronome">128 BPM<\/button>/g)).toHaveLength(1);
    expect(railOpen).not.toContain('aria-haspopup="dialog"');

    let open = false;
    const setShowMetronome = vi.fn((update: boolean | ((prev: boolean) => boolean)) => {
      open = typeof update === 'function' ? update(open) : update;
    });
    const tree = SongHeader(makeHeaderProps({ bpm: 128, showMetronome: open, setShowMetronome, metronomePresentation: 'panel' }));
    const bpmButtons = findElements(tree, (el) => el.type === 'button' && Boolean(el.props.className?.includes('metronome-trigger')));
    expect(bpmButtons).toHaveLength(1);

    bpmButtons[0].props.onClick?.();
    expect(open).toBe(true);
    bpmButtons[0].props.onClick?.();
    expect(open).toBe(false);
  });
});

describe('song font size context menu control', () => {
  it('renders accessible A-/A+ controls with current size, clamps updates, and disables boundary buttons', () => {
    const onLyricsSize = vi.fn();
    const midMarkup = renderToStaticMarkup(createElement(SongFontSizeControl, {
      lyricsSize: 16,
      lyricsRange: { min: 12, max: 24 },
      onLyricsSize,
    }));
    expect(midMarkup).toContain('role="group" aria-label="Font size"');
    expect(midMarkup).toContain('aria-label="Decrease font size"');
    expect(midMarkup).toContain('>A−</button>');
    expect(midMarkup).toContain('aria-label="Font size 16px">16px</output>');
    expect(midMarkup).toContain('aria-label="Increase font size"');
    expect(midMarkup).toContain('>A+</button>');
    expect(midMarkup).not.toContain('disabled=""');

    const tree = SongFontSizeControl({
      lyricsSize: 16,
      lyricsRange: { min: 12, max: 24 },
      onLyricsSize,
    });
    const decrease = findElements(tree, (el) => el.type === 'button' && el.props['aria-label'] === 'Decrease font size')[0];
    const increase = findElements(tree, (el) => el.type === 'button' && el.props['aria-label'] === 'Increase font size')[0];
    decrease.props.onClick?.();
    increase.props.onClick?.();
    expect(onLyricsSize).toHaveBeenNthCalledWith(1, 15);
    expect(onLyricsSize).toHaveBeenNthCalledWith(2, 17);

    const minMarkup = renderToStaticMarkup(createElement(SongFontSizeControl, {
      lyricsSize: 12,
      lyricsRange: { min: 12, max: 24 },
      onLyricsSize,
    }));
    expect(minMarkup).toMatch(/aria-label="Decrease font size"[^>]*disabled=""/);
    expect(minMarkup).not.toMatch(/aria-label="Increase font size"[^>]*disabled=""/);

    const maxMarkup = renderToStaticMarkup(createElement(SongFontSizeControl, {
      lyricsSize: 24,
      lyricsRange: { min: 12, max: 24 },
      onLyricsSize,
    }));
    expect(maxMarkup).not.toMatch(/aria-label="Decrease font size"[^>]*disabled=""/);
    expect(maxMarkup).toMatch(/aria-label="Increase font size"[^>]*disabled=""/);
  });
});

describe('song header capo visibility', () => {
  it('omits capo chip when capo is undefined, 0, or null', () => {
    for (const capo of [undefined, 0, null as unknown as undefined]) {
      const markup = renderToStaticMarkup(createElement(SongHeader, makeHeaderProps({
        activeSong: { id: '1', title: 'Song', artist: 'Artist', capo },
        displayedKey: 'G',
      })));
      expect(markup).not.toContain('Capo');
      expect(markup).not.toContain('Off');
      expect(markup).toContain('>G</output>');
    }
  });

  it('shows a single compact capo chip when capo is set', () => {
    const markup = renderToStaticMarkup(createElement(SongHeader, makeHeaderProps({
      activeSong: { id: '1', title: 'Song', artist: 'Artist', capo: 3 },
      displayedKey: 'G',
    })));
    expect(markup.match(/aria-label="Capo 3">Capo 3<\/span>/g)).toHaveLength(1);
    expect(markup).not.toContain('song-page-mobile-summary');
  });
});

function deferred() {
  let resolve!: () => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<void>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe('optimistic like controller', () => {
  it('flips liked state immediately before the API resolves and refreshes afterwards', async () => {
    const likeReq = deferred();
    const changes: boolean[] = [];
    const refresh = vi.fn();
    const onError = vi.fn();
    const controller = createOptimisticLikeController(false, (liked) => changes.push(liked));

    const pending = controller.toggle({
      like: () => likeReq.promise,
      unlike: vi.fn(async () => undefined),
      refresh,
      onError,
    });

    expect(controller.getLiked()).toBe(true);
    expect(changes).toEqual([true]);
    expect(refresh).not.toHaveBeenCalled();

    likeReq.resolve();
    await pending;

    expect(controller.getLiked()).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('reverts to the previous state and surfaces the error when the API rejects', async () => {
    const likeReq = deferred();
    const changes: boolean[] = [];
    const refresh = vi.fn();
    const onError = vi.fn();
    const controller = createOptimisticLikeController(false, (liked) => changes.push(liked));

    const pending = controller.toggle({
      like: () => likeReq.promise,
      unlike: vi.fn(async () => undefined),
      refresh,
      onError,
    });

    expect(controller.getLiked()).toBe(true);
    likeReq.reject(new Error('Network down'));
    await pending;

    expect(controller.getLiked()).toBe(false);
    expect(changes).toEqual([true, false]);
    expect(onError).toHaveBeenCalledWith('Network down');
    expect(refresh).not.toHaveBeenCalled();
  });

  it('serializes double-click toggles in flight without issuing concurrent API calls', async () => {
    const likeReq = deferred();
    const unlikeReq = deferred();
    const like = vi.fn(() => likeReq.promise);
    const unlike = vi.fn(() => unlikeReq.promise);
    const refresh = vi.fn();
    const onError = vi.fn();
    const controller = createOptimisticLikeController(false, () => undefined);
    const persistence = { like, unlike, refresh, onError };

    const first = controller.toggle(persistence);
    expect(controller.getLiked()).toBe(true);
    expect(like).toHaveBeenCalledTimes(1);

    await controller.toggle(persistence);
    expect(controller.getLiked()).toBe(false);
    expect(like).toHaveBeenCalledTimes(1);
    expect(unlike).not.toHaveBeenCalled();

    likeReq.resolve();
    await vi.waitFor(() => expect(unlike).toHaveBeenCalledTimes(1));

    unlikeReq.resolve();
    await first;

    expect(controller.getLiked()).toBe(false);
    expect(refresh).toHaveBeenCalledTimes(1);
    expect(onError).not.toHaveBeenCalled();
  });

  it('coalesces triple-clicks while in flight into a single API call', async () => {
    const likeReq = deferred();
    const like = vi.fn(() => likeReq.promise);
    const unlike = vi.fn(async () => undefined);
    const refresh = vi.fn();
    const controller = createOptimisticLikeController(false, () => undefined);
    const persistence = { like, unlike, refresh, onError: vi.fn() };

    const first = controller.toggle(persistence);
    await controller.toggle(persistence);
    await controller.toggle(persistence);
    expect(controller.getLiked()).toBe(true);

    likeReq.resolve();
    await first;

    expect(like).toHaveBeenCalledTimes(1);
    expect(unlike).not.toHaveBeenCalled();
    expect(controller.getLiked()).toBe(true);
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('reverts to the last confirmed state and refreshes when a queued follow-up fails', async () => {
    const likeReq = deferred();
    const unlikeReq = deferred();
    const unlike = vi.fn(() => unlikeReq.promise);
    const refresh = vi.fn();
    const onError = vi.fn();
    const controller = createOptimisticLikeController(false, () => undefined);
    const persistence = {
      like: () => likeReq.promise,
      unlike,
      refresh,
      onError,
    };

    const first = controller.toggle(persistence);
    await controller.toggle(persistence);
    expect(controller.getLiked()).toBe(false);

    likeReq.resolve();
    await vi.waitFor(() => expect(unlike).toHaveBeenCalledTimes(1));
    unlikeReq.reject(new Error('Could not remove'));
    await first;

    expect(controller.getLiked()).toBe(true);
    expect(onError).toHaveBeenCalledWith('Could not remove');
    expect(refresh).toHaveBeenCalledTimes(1);
  });

  it('ignores stale server sync while in flight and reflects external updates when idle', async () => {
    const likeReq = deferred();
    const changes: boolean[] = [];
    const controller = createOptimisticLikeController(false, (liked) => changes.push(liked));

    const first = controller.toggle({
      like: () => likeReq.promise,
      unlike: vi.fn(async () => undefined),
      refresh: vi.fn(),
      onError: vi.fn(),
    });
    controller.syncServerLiked(false);
    expect(controller.getLiked()).toBe(true);

    likeReq.resolve();
    await first;
    controller.syncServerLiked(true);
    expect(controller.getLiked()).toBe(true);

    controller.syncServerLiked(false);
    expect(controller.getLiked()).toBe(false);
    expect(changes.at(-1)).toBe(false);
  });
});

describe('desktop song-page right rail layout', () => {
  const baseSongPageProps = {
    library: { playlists: [], items: [] },
    songFont: 'roboto-mono' as const,
    headingFont: 'inter' as const,
    displayPreferences: { lyrics: 16, chords: 16, heading: 12, chordGap: 6, lineGap: 14, headingGap: 12, sectionEnd: 26 },
    queue: { songs: [], currentIndex: -1, source: '', history: [], fallbackSongs: [] },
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
  };

  it('places the single song header and chord strip inside the complementary Song tools rail outside the song body', () => {
    const song = {
      id: 'rail-1',
      title: 'Hotel California',
      artist: 'Eagles',
      tonality: 'Bm',
      capo: 2,
      bpm: 112,
      tuning: 'Standard',
      sections: [
        {
          name: 'Verse',
          lines: [
            { type: 'chords' as const, chords: [{ chord: 'Bm', position: 0 }, { chord: 'F#', position: 10 }, { chord: 'A', position: 18 }] },
            { type: 'lyrics' as const, text: 'On a dark desert highway' },
          ],
        },
      ],
    };
    const markup = renderToStaticMarkup(createElement(SongPage, {
      ...baseSongPageProps,
      song,
      originalSong: song,
    }));

    expect(markup.match(/<aside class="song-page-rail" role="complementary" aria-label="Song tools">/g)).toHaveLength(1);
    expect(markup.match(/<header class="song-page-header" aria-label="Song controls">/g)).toHaveLength(1);
    expect(markup.match(/class="song-chord-strip" aria-label="Song chords"/g)).toHaveLength(1);

    const railMatch = markup.match(/<aside class="song-page-rail"[\s\S]*?<\/aside>/);
    expect(railMatch).not.toBeNull();
    const railMarkup = railMatch![0];
    expect(railMarkup).toContain('<header class="song-page-header" aria-label="Song controls">');
    expect(railMarkup).toContain('class="song-chord-strip" aria-label="Song chords"');
    expect(railMarkup).toContain('>CHORDS</span>');
    expect(railMarkup).toContain('>Bm</button>');
    expect(railMarkup).toContain('>F#</button>');
    expect(railMarkup).toContain('>A</button>');
    expect(railMarkup).not.toContain('sounding-key');
    expect(railMarkup).not.toContain('Concert pitch');
    expect(railMarkup).toContain('aria-label="Transpose"');
    expect(railMarkup).toContain('aria-label="Capo 2"');
    expect(railMarkup).toContain('>112 BPM</button>');
    expect(railMarkup).toContain('>Standard</button>');

    const bodyStart = markup.indexOf('<div class="song-page-body">');
    expect(bodyStart).toBeGreaterThan(markup.indexOf('</aside>'));
    const bodyMarkup = markup.slice(bodyStart);
    expect(bodyMarkup).not.toContain('song-chord-strip');
    expect(bodyMarkup).not.toContain('song-page-header');
  });

  it('keeps RTL direction scoped to the sheet so Hebrew songs leave the rail on the right', () => {
    const hebrewSong = {
      id: 'rtl-1',
      title: 'אקדח',
      artist: 'אביתר בנאי',
      sections: [
        {
          name: 'בית',
          lines: [
            { type: 'chords' as const, chords: [{ chord: 'Am', position: 0 }] },
            { type: 'lyrics' as const, text: 'מילים לשיר בעברית' },
          ],
        },
      ],
    };
    const markup = renderToStaticMarkup(createElement(SongPage, {
      ...baseSongPageProps,
      song: hebrewSong,
      originalSong: hebrewSong,
    }));

    expect(markup).toMatch(/<div class="sheet[^"]*" dir="rtl"/);
    expect(markup).not.toMatch(/<div class="song-page-layout[^"]*"[^>]*dir="rtl"/);
    expect(markup).not.toMatch(/<aside class="song-page-rail"[^>]*dir="rtl"/);
  });

  it('renders a subtle direction arrow only when section direction differs from song direction', () => {
    const hebrewMixed = {
      id: 'rtl-ltr-1',
      title: 'אקדח',
      artist: 'אביתר בנאי',
      sections: [
        {
          name: 'פתיחה',
          ltr: true,
          lines: [{ type: 'chords' as const, chords: [{ chord: 'Am', position: 0 }, { chord: 'G', position: 4 }] }],
        },
        {
          name: 'בית',
          direction: 'rtl' as const,
          lines: [
            { type: 'chords' as const, chords: [{ chord: 'Am', position: 0 }] },
            { type: 'lyrics' as const, text: 'מילים לשיר בעברית' },
          ],
        },
      ],
    };
    const rtlMarkup = renderToStaticMarkup(createElement(SongPage, {
      ...baseSongPageProps,
      song: hebrewMixed,
      originalSong: hebrewMixed,
    }));

    expect(rtlMarkup.match(/class="song-section-ltr"/g)).toHaveLength(1);
    expect(rtlMarkup).toContain('class="ltr-arrow"');
    expect(rtlMarkup).toContain('aria-label="Read chords left to right"');
    expect(rtlMarkup).not.toContain('class="song-section-rtl"');
    expect(rtlMarkup).not.toContain('>LTR<');

    const englishMixed = {
      id: 'ltr-1',
      title: 'English Song',
      artist: 'Artist',
      sections: [
        {
          name: 'Intro',
          ltr: true,
          lines: [
            { type: 'chords' as const, chords: [{ chord: 'C', position: 0 }] },
            { type: 'lyrics' as const, text: 'English lyrics here' },
          ],
        },
        {
          name: 'Bridge',
          direction: 'rtl' as const,
          lines: [
            { type: 'chords' as const, chords: [{ chord: 'Am', position: 0 }, { chord: 'G', position: 4 }] },
          ],
        },
      ],
    };
    const ltrMarkup = renderToStaticMarkup(createElement(SongPage, {
      ...baseSongPageProps,
      song: englishMixed,
      originalSong: englishMixed,
    }));
    expect(ltrMarkup).not.toContain('song-section-ltr');
    expect(ltrMarkup.match(/class="song-section-rtl"/g)).toHaveLength(1);
    expect(ltrMarkup).toContain('class="rtl-arrow"');
    expect(ltrMarkup).toContain('aria-label="Read chords right to left"');
  });

  it('renders pre-section song info collapsed by default inside a native details element', () => {
    const songWithInfo = {
      id: 'info-collapse-1',
      title: 'Hallelujah',
      artist: 'Jeff Buckley',
      sections: [
        {
          name: '',
          kind: 'info' as const,
          lines: [{ type: 'lyrics' as const, text: 'Capo 5, fingerpick gently' }],
        },
        {
          name: 'Verse 1',
          lines: [{ type: 'lyrics' as const, text: 'Now I heard there was a secret chord' }],
        },
      ],
    };
    const markup = renderToStaticMarkup(createElement(SongPage, {
      ...baseSongPageProps,
      song: songWithInfo,
      originalSong: songWithInfo,
    }));

    expect(markup).toContain('<section class="song-section song-section--info" aria-label="Song info">');
    expect(markup).toContain('<details class="song-info-details">');
    expect(markup).not.toContain('<details class="song-info-details" open');
    expect(markup).toContain('<summary class="song-info-summary">');
    expect(markup).toContain('Song info');
    expect(markup).toContain('Capo 5, fingerpick gently');
  });

  it('defines layout-transparent rail below 1024px and a sticky LTR right rail at >=1024px', () => {
    expect(emberCss).toMatch(/\.song-page-rail\s*\{\s*display:\s*contents;\s*\}/);
    expect(emberCss).toContain('--song-rail-width: 300px;');
    expect(emberCss).toMatch(/@media \(min-width: 1280px\)\s*\{[\s\S]*--song-rail-width:\s*320px;/);
    expect(emberCss).toMatch(/@media \(min-width: 768px\)\s*\{\s*\.metronome-panel\s*\{[^}]*position:\s*fixed;[^}]*top:\s*var\(--song-header-height\);/);
    expect(emberCss).toMatch(
      /@media \(min-width: 1024px\)\s*\{[\s\S]*\.song-page-layout\.stage-shell\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+var\(--song-rail-width\);[^}]*grid-template-areas:\s*"body rail";[^}]*direction:\s*ltr;/,
    );
    expect(emberCss).toMatch(
      /\.song-page-rail\s*\{[^}]*grid-area:\s*rail;[^}]*position:\s*sticky;[^}]*top:\s*0;[^}]*height:\s*100dvh;[^}]*overflow-y:\s*auto;/,
    );
    expect(emberCss).toMatch(/\.song-page-rail \.song-page-header\s*\{[^}]*position:\s*static;/);
    expect(emberCss).toMatch(/\.song-page-rail \.song-chord-strip-list\s*\{[^}]*flex-wrap:\s*wrap;/);
    expect(emberCss).toMatch(/\.song-page-rail \.key-notes\.song-header-key-notes\s*\{[^}]*position:\s*static;/);
    expect(emberCss).toMatch(/\.song-page-rail \.metronome-panel\s*\{[^}]*position:\s*relative;[^}]*border-left:\s*0;/);
    expect(emberCss).not.toContain('.has-metronome-panel');
    expect(emberCss).toMatch(/html\s*\{[^}]*scrollbar-gutter:\s*stable;/);
    expect(emberCss).toMatch(/\.song-page-rail\s*\{[^}]*overflow-y:\s*auto;[^}]*scrollbar-gutter:\s*stable;/);
    expect(emberCss).toMatch(/\.metronome-panel\s*\{[^}]*overflow-y:\s*auto;[^}]*scrollbar-gutter:\s*stable;/);
  });

  it('uses Edit song for user-created published songs and keeps Edit my version for catalog songs', () => {
    const ownSong = {
      id: 'user-song-1',
      title: 'My Original',
      artist: 'Original',
      user_owned: true,
      status: 'published' as const,
      sections: [{ name: 'Verse', lines: [{ type: 'lyrics' as const, text: 'My own lyrics' }] }],
    };
    const draftSong = { ...ownSong, status: 'draft' as const };
    const catalogSong = {
      id: 'cat-song-1',
      title: 'Catalog Hit',
      artist: 'The Band',
      user_owned: false,
      sections: [{ name: 'Verse', lines: [{ type: 'lyrics' as const, text: 'Catalog lyrics' }] }],
    };

    expect(songMenuMode(ownSong, ownSong)).toBe('own');
    expect(songMenuMode(draftSong, draftSong)).toBe('draft');
    expect(songMenuMode(ownSong, ownSong, 'preview')).toBe('draft');
    expect(songMenuMode(catalogSong, catalogSong)).toBe('catalog');

    const ownMarkup = renderToStaticMarkup(createElement(SongPage, {
      ...baseSongPageProps,
      song: ownSong,
      originalSong: ownSong,
      onEditSong: () => undefined,
      onEditPersonalVersion: () => undefined,
    }));
    expect(ownMarkup).toContain('aria-label="Actions for My Original"');
    expect(ownMarkup).not.toContain('song-page-draft-badge');
    expect(ownMarkup).not.toContain('song-page-draft-banner');
    expect(ownMarkup).not.toContain('Edit my version');

    expect(songPageSource).toContain('isOwnSong ?');
    expect(songPageSource).toContain('onEditSong(activeSong)');
    expect(songPageSource).toContain('Edit song');
    expect(personalToolsSource).toContain('Edit my version');
  });

  it('omits back button, title, artist, cover, and inline font size from both rail and mobile headers while keeping compact controls', () => {
    const activeSong = {
      id: 'rail-id-1',
      title: 'Hotel California',
      artist: 'Eagles',
      capo: 2,
      album_cover_url: 'https://example.com/cover.jpg',
    };
    const railMarkup = renderToStaticMarkup(createElement(SongHeader, makeHeaderProps({
      activeSong,
      metronomePresentation: 'rail',
      tuning: 'Standard',
      actions: createElement('button', { type: 'button', 'aria-label': 'Song menu' }, '...'),
      queueControls: createElement('div', { className: 'queue-controls' }, 'Q'),
    })));

    expect(railMarkup).not.toContain('Hotel California');
    expect(railMarkup).not.toContain('Eagles');
    expect(railMarkup).not.toContain('song-page-header-id');
    expect(railMarkup).not.toContain('class="cover');
    expect(railMarkup).not.toContain('<h1');
    expect(railMarkup).not.toContain('aria-label="Back"');
    expect(railMarkup).not.toContain('aria-label="Lyric size"');
    expect(railMarkup).not.toContain('A−');
    expect(railMarkup).not.toContain('app-version');
    expect(railMarkup).toContain('aria-label="Song menu"');
    expect(railMarkup).toContain('class="queue-controls"');
    expect(railMarkup).toContain('aria-label="Transpose"');
    expect(railMarkup).toContain('aria-label="Capo 2"');
    expect(railMarkup).toContain('aria-label="Like song"');
    expect(railMarkup).toContain('>100 BPM</button>');
    expect(railMarkup).toContain('>Standard</button>');

    const mobileMarkup = renderToStaticMarkup(createElement(SongHeader, makeHeaderProps({
      activeSong,
      metronomePresentation: 'modal',
      draftLabel: 'Draft',
    })));

    expect(mobileMarkup).not.toContain('Hotel California');
    expect(mobileMarkup).not.toContain('song-page-header-title');
    expect(mobileMarkup).not.toContain('aria-label="Back"');
    expect(mobileMarkup).toContain('song-page-draft-badge">Draft<');
    expect(mobileMarkup).not.toContain('class="cover');
    expect(mobileMarkup).not.toContain('Eagles');
    expect(mobileMarkup).not.toContain('<h1');
    expect(mobileMarkup).toContain('aria-label="Transpose"');
    expect(mobileMarkup).toContain('aria-label="Like song"');
  });

  it('keeps the song hero compact without duplicating identity or back buttons in header or wide-desktop rail', () => {
    const song = {
      id: 'hero-1',
      title: 'Hotel California',
      artist: 'Eagles',
      album_cover_url: 'https://example.com/cover.jpg',
      sections: [{ name: 'Intro', lines: [{ type: 'chords' as const, chords: [{ chord: 'Bm', position: 0 }] }] }],
    };
    const markup = renderToStaticMarkup(createElement(SongPage, {
      ...baseSongPageProps,
      song,
      originalSong: song,
    }));

    const headerMatch = markup.match(/<header class="song-page-header"[\s\S]*?<\/header>/);
    expect(headerMatch).not.toBeNull();
    const headerMarkup = headerMatch![0];
    expect(headerMarkup).not.toContain('>Hotel California<');
    expect(headerMarkup).not.toContain('song-page-header-title');
    expect(headerMarkup).not.toContain('song-page-header-id');
    expect(headerMarkup).not.toContain('<h1');
    expect(headerMarkup).not.toContain('class="cover');
    expect(headerMarkup).not.toContain('Eagles');
    expect(headerMarkup).not.toContain('aria-label="Back"');
    expect(headerMarkup).not.toContain('song-page-back');
    expect(headerMarkup).toContain('aria-label="Actions for Hotel California"');

    const bodyStart = markup.indexOf('<div class="song-page-body">');
    const bodyMarkup = markup.slice(bodyStart);
    expect(bodyMarkup).toContain('class="song-page-hero song-page-hero--body"');
    expect(bodyMarkup).toContain('<img src="https://example.com/cover.jpg"');
    expect(bodyMarkup).toContain('<h1>Hotel California</h1>');
    expect(bodyMarkup).toContain('class="song-page-artist">Eagles</button>');
    expect(bodyMarkup).toContain('class="app-version song-page-mobile-version"');

    expect(songPageCss).not.toContain('min-height:285px');
    expect(songPageCss).toMatch(/\.song-page-hero\{[^}]*min-height:0;padding:0/);
    expect(emberCss).toMatch(
      /\.song-page-rail \.song-page-header\s*\{[^}]*grid-template-areas:\s*"actions"\s*"controls";/,
    );
    expect(emberCss).not.toContain('"cover identity identity"');
    expect(emberCss).not.toContain('"back version actions"');
    expect(emberCss).toMatch(/\.song-page-hero\s*\{[^}]*min-height:\s*0;[^}]*padding:\s*0;[^}]*margin:\s*8px 16px 4px;/);
    expect(emberCss).toMatch(/\.song-page-hero > \.cover\s*\{[^}]*width:\s*40px;[^}]*height:\s*40px;/);
    expect(emberCss).toMatch(/\.song-page-hero h1\s*\{[^}]*font-size:\s*19px;/);
    expect(emberCss).toMatch(/\.song-page-hero--body\s*\{[^}]*display:\s*flex;[^}]*margin:\s*0 auto 10px;/);
    expect(emberCss).toMatch(/\.song-page-hero--body > \.cover\s*\{[^}]*width:\s*44px;[^}]*height:\s*44px;/);
    expect(emberCss).toMatch(/\.song-page-hero--body h1\s*\{\s*font-size:\s*20px;\s*\}/);
    expect(emberCss).toMatch(/\.song-page-body\s*\{[^}]*padding:\s*12px 24px 40px 0;/);
    expect(emberCss).not.toContain('.song-page-rail .song-page-header .app-version');
    expect(emberCss).not.toContain('.song-page-header .app-version');
    expect(emberCss).toMatch(/@media \(min-width: 768px\)\s*\{[\s\S]*\.song-page-mobile-version\s*\{\s*display:\s*none;\s*\}/);
  });
});

describe('draft and unsaved preview reader mode', () => {
  const baseSongPageProps = {
    library: { playlists: [{ id: 'liked', name: 'Liked Songs', kind: 'liked' as const }], items: [] },
    songFont: 'roboto-mono' as const,
    headingFont: 'inter' as const,
    displayPreferences: { lyrics: 16, chords: 16, heading: 12, chordGap: 6, lineGap: 14, headingGap: 12, sectionEnd: 26 },
    queue: { songs: [], currentIndex: -1, source: '', history: [], fallbackSongs: [] },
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
  };

  it('renders unsaved editor draft preview with full rail tools, Draft preview badge, Back to editor, and disabled like/playlist actions', () => {
    const previewSong = {
      id: 'draft-preview',
      title: 'Unsaved Sketch',
      artist: 'Daft Punk',
      tonality: 'Am',
      capo: 2,
      bpm: 112,
      tuning: 'Drop D',
      user_owned: true,
      status: 'draft' as const,
      strummings: [{ part: 'Verse', denominator: 8, bpm: 112, is_triplet: false, measures: [1, 202, 1, 101, 202, 101, 1, 101] }],
      sections: [
        {
          name: 'Verse',
          lines: [
            { type: 'chords' as const, chords: [{ chord: 'Am', position: 0 }, { chord: 'G', position: 8 }] },
            { type: 'lyrics' as const, text: 'Testing full reader preview' },
          ],
        },
      ],
    };

    const markup = renderToStaticMarkup(createElement(SongPage, {
      ...baseSongPageProps,
      song: previewSong,
      originalSong: previewSong,
      draftMode: 'preview',
      onEditDraft: () => undefined,
    }));

    expect(markup).toContain('<aside class="song-page-rail" role="complementary" aria-label="Song tools">');
    expect(markup).toContain('aria-label="Transpose"');
    expect(markup).toContain('>112 BPM</button>');
    expect(markup).toContain('>Drop D</button>');
    expect(markup).toContain('class="song-chord-strip" aria-label="Song chords"');
    expect(markup).toContain('STRUMMING PATTERN');
    expect(markup).toContain('meta-badge is-draft song-page-draft-badge">Draft preview<');
    expect(markup).toContain('class="song-page-draft-banner"');
    expect(markup).toContain('>Back to editor</button>');
    expect(markup).toContain('disabled=""');
    expect(markup).toContain('aria-label="Save draft to like"');
    expect(markup).not.toContain('class="song-page-controls"');
    expect(markup).not.toContain('Edit my version');
    expect(markup).not.toContain('Submit as correction');
  });

  it('renders a saved draft in the full reader with Draft badge, Edit draft action, and working like/playlist controls', () => {
    const savedDraft = {
      id: 'user-draft-9',
      title: 'Saved Work',
      artist: 'The Paper Moons',
      tonality: 'G',
      bpm: 96,
      user_owned: true,
      status: 'draft' as const,
      sections: [
        {
          name: 'Chorus',
          lines: [
            { type: 'chords' as const, chords: [{ chord: 'G', position: 0 }, { chord: 'D', position: 6 }] },
            { type: 'lyrics' as const, text: 'Play saved draft directly' },
          ],
        },
      ],
    };

    const markup = renderToStaticMarkup(createElement(SongPage, {
      ...baseSongPageProps,
      song: savedDraft,
      originalSong: savedDraft,
      draftMode: 'draft',
      onEditDraft: () => undefined,
    }));

    expect(markup).toContain('meta-badge is-draft song-page-draft-badge">Draft<');
    expect(markup).toContain('>Edit draft</button>');
    expect(markup).toContain('aria-label="Like song"');
    expect(markup).not.toContain('aria-label="Save draft to like"');
    expect(markup).toContain('class="song-page-controls"');
  });

  it('keeps published songs free of draft badges and draft banners', () => {
    const published = {
      id: 'pub-1',
      title: 'Published Song',
      artist: 'Artist',
      status: 'published' as const,
      sections: [{ name: 'Verse', lines: [{ type: 'lyrics' as const, text: 'Hello' }] }],
    };

    const markup = renderToStaticMarkup(createElement(SongPage, {
      ...baseSongPageProps,
      song: published,
      originalSong: published,
    }));

    expect(markup).not.toContain('song-page-draft-badge');
    expect(markup).not.toContain('song-page-draft-banner');
    expect(markup).toContain('aria-label="Like song"');
    expect(markup).toContain('class="song-page-controls"');
  });

  it('displays canonical chord spellings across the chord strip, song sheet, and chord shape modal', () => {
    const song = {
      id: 'canon-1',
      title: 'Autumn Leaves',
      artist: 'Jazz Trio',
      sections: [
        {
          name: 'Verse',
          lines: [
            {
              type: 'chords' as const,
              chords: [
                { chord: 'F#m7-5', position: 0 },
                { chord: 'F#ø7', position: 10 },
                { chord: 'C°7', position: 18 },
                { chord: 'C+', position: 24 },
              ],
            },
            { type: 'lyrics' as const, text: 'The falling leaves drift by the window' },
          ],
        },
      ],
    };

    const markup = renderToStaticMarkup(createElement(SongPage, {
      ...baseSongPageProps,
      song,
      originalSong: song,
    }));

    expect(markup).toContain('>F#m7b5</button>');
    expect(markup).toContain('>Cdim7</button>');
    expect(markup).toContain('>Caug</button>');
    expect(markup).not.toContain('>F#m7-5<');
    expect(markup).not.toContain('>F#ø7<');
    expect(markup).not.toContain('>C°7<');
    expect(markup).not.toContain('>C+<');
    expect(markup).toContain('artist-cover song-page-artist-avatar cover-generative');

    const modalMarkup = renderToStaticMarkup(createElement(ShapeModal, {
      title: 'F#m7-5',
      shapes: [{ frets: [2, 3, 2, 2, -1, 2] }],
      index: 0,
      select: () => undefined,
      close: () => undefined,
    }));
    expect(modalMarkup).toContain('aria-label="F#m7b5 chord shape"');
    expect(modalMarkup).toContain('<h2>F#m7b5</h2>');
    expect(modalMarkup).toContain('aria-label="Fret diagram for F#m7b5"');
  });
});
