import { describe, expect, it } from 'vitest';
import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { SongPage } from './SongPage';
import { SongHeader } from './SongHeader';
import { ShapeModal } from './ChordShapeModal';
import { PersonalVersionTools } from './PersonalVersionTools';
import { chordDisplayOffsets, chordShapeDisplay, embeddedShapesForChord, instrumentForSong, safeSourceLink, safeUltimateGuitarUrl, sectionsFromPersonalText, songDirection, wrapChordedLine } from './songPageUtils';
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
    expect(markup).toMatch(/aria-expanded="false" aria-controls="song-metronome"[^>]*>100 BPM<\/button>/);
    expect(markup).toMatch(/id="song-metronome" hidden/);
    expect(markup).toContain('aria-label="Transpose"');
    expect(markup).toContain('aria-label="Transpose down"');
    expect(markup).toContain('aria-label="Transpose 0 semitones"');
    expect(markup).toContain('aria-label="Transpose up"');
    expect(markup).not.toContain('Use original shapes');
    expect(markup).toMatch(/<button[^>]*aria-label="Reset transpose"[^>]*><output aria-label="Transpose 0 semitones">0<\/output><\/button>/);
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
  });
});

describe('song header transpose controls', () => {
  it('omits the dedicated reset button and keeps center-key reset on desktop and mobile', () => {
    const markup = renderToStaticMarkup(createElement(SongHeader, {
      actions: null,
      activeSong: { id: '1', title: 'Song', artist: 'Artist' },
      onBack: () => undefined,
      onArtist: () => undefined,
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
      lyricsSize: 16,
      onLyricsSize: () => undefined,
      lyricsRange: { min: 12, max: 24 },
      mobileToolsOpen: true,
      setMobileToolsOpen: () => undefined,
    }));

    expect(markup).not.toContain('↺');
    const pills = markup.match(/<div class="transpose-pill"[\s\S]*?<\/div>/g) ?? [];
    expect(pills).toHaveLength(2);
    for (const pill of pills) {
      expect(pill.match(/<button\b/g)).toHaveLength(3);
      expect(pill).toContain('aria-label="Transpose down"');
      expect(pill).toMatch(/<button[^>]*aria-label="Reset transpose, key D"[^>]*><output aria-label="Transpose \+2 semitones">D<\/output><\/button>/);
      expect(pill).toContain('aria-label="Transpose up"');
    }
  });
});
