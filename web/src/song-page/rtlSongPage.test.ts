import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { SongFont } from '../hebrewFont';
import { DEFAULT_READER_DISPLAY_PREFERENCES } from '../readerDisplayPreferences';
import { emptyQueue } from '../songQueue';
import type { Song } from '../types';
import { SongPage } from './SongPage';

const indexHtml: string = readFileSync(new URL('../../index.html', import.meta.url), 'utf8');
const emberCss: string = readFileSync(new URL('../ember.css', import.meta.url), 'utf8');
const songPageCss: string = readFileSync(new URL('./song-page.css', import.meta.url), 'utf8');
const hebrewFontCss: string = readFileSync(new URL('./hebrew-font.css', import.meta.url), 'utf8');

function renderSongPage(
  song: Song,
  options?: { songFont?: SongFont; headingFont?: SongFont; sheetPending?: boolean },
): string {
  return renderToStaticMarkup(
    createElement(SongPage, {
      song,
      originalSong: song,
      library: { playlists: [], items: [], songs: [] },
      songFont: options?.songFont ?? 'assistant',
      headingFont: options?.headingFont ?? 'assistant',
      displayPreferences: DEFAULT_READER_DISPLAY_PREFERENCES,
      queue: emptyQueue(),
      sheetPending: options?.sheetPending,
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
    }),
  );
}

const hebrewSong: Song = {
  id: 'tab4u-ekdach',
  title: 'אקדח',
  artist: 'אביתר בנאי',
  tonality: 'Gm',
  search_source: 'tab4u',
  source_url: 'https://www.tab4u.com/tabs/songs/123_ekdach.html',
  sections: [
    {
      name: 'פתיחה',
      ltr: true,
      lines: [
        { type: 'chords', chords: [{ chord: 'Gm', position: 0 }, { chord: 'F', position: 6 }] },
      ],
    },
    {
      name: 'בית',
      lines: [
        { type: 'chords', chords: [{ chord: 'Gm', position: 0 }, { chord: 'Eb', position: 8 }] },
        { type: 'lyrics', text: 'תשכבי על הרצפה' },
      ],
    },
    {
      name: 'פזמון',
      lines: [
        { type: 'chords', chords: [{ chord: 'Cm', position: 0 }] },
        { type: 'lyrics', text: 'שקט עכשיו' },
      ],
    },
  ],
};

const englishSong: Song = {
  id: 'ug-english',
  title: 'Blackbird',
  artist: 'The Beatles',
  tonality: 'G',
  search_source: 'ultimate-guitar',
  sections: [
    {
      name: 'Intro',
      ltr: true,
      lines: [
        { type: 'chords', chords: [{ chord: 'G', position: 0 }, { chord: 'Am7', position: 6 }] },
      ],
    },
    {
      name: 'Verse 1',
      lines: [
        { type: 'chords', chords: [{ chord: 'G', position: 0 }] },
        { type: 'lyrics', text: 'Blackbird singing in the dead of night' },
      ],
    },
  ],
};

describe('RTL song page markup', () => {
  it('aligns both mobile and desktop heroes with RTL direction for Hebrew songs', () => {
    const markup = renderSongPage(hebrewSong);
    expect(markup).toContain('<div class="song-page-hero" dir="rtl">');
    expect(markup).toContain('<div class="song-page-hero song-page-hero--body" dir="rtl">');
    expect(markup).toContain('class="sheet hebrew-font-assistant song-font-assistant" dir="rtl"');
    expect(markup).toContain('<h1>אקדח</h1>');
    expect(markup).toContain('>אביתר בנאי</button>');
  });

  it('keeps hero and sheet direction LTR for English songs', () => {
    const markup = renderSongPage(englishSong, { songFont: 'inter', headingFont: 'inter' });
    expect(markup).toContain('<div class="song-page-hero" dir="ltr">');
    expect(markup).toContain('<div class="song-page-hero song-page-hero--body" dir="ltr">');
    expect(markup).toContain('class="sheet hebrew-font-inter song-font-inter" dir="ltr"');
  });

  it('renders an accessible arrow-only LTR chord-reading indicator only on RTL sections marked ltr', () => {
    const rtlMarkup = renderSongPage(hebrewSong);
    expect(rtlMarkup).toContain(
      '<h3 class="song-section-label"><span>פתיחה</span><span class="song-section-ltr" dir="ltr" role="img" title="Read chords left to right" aria-label="Read chords left to right"><svg class="ltr-arrow" viewBox="0 0 12 10" aria-hidden="true">',
    );
    expect(rtlMarkup).toContain('d="M1.5 5h9M7.25 1.75 10.5 5 7.25 8.25"');
    expect(rtlMarkup).not.toContain('<span>LTR</span>');
    // Only the Intro section carries the indicator; Verse and Chorus do not.
    expect(rtlMarkup.match(/class="song-section-ltr"/g)).toHaveLength(1);
    expect(rtlMarkup).toContain('<h3 class="song-section-label"><span>בית</span></h3>');
    expect(rtlMarkup).toContain('<h3 class="song-section-label"><span>פזמון</span></h3>');

    // LTR songs omit the redundant indicator even if a section has ltr: true.
    const ltrMarkup = renderSongPage(englishSong, { songFont: 'inter', headingFont: 'inter' });
    expect(ltrMarkup).not.toContain('song-section-ltr');
    expect(ltrMarkup).not.toContain('ltr-arrow');
  });

  it('keeps the English loading status LTR inside an RTL sheet', () => {
    const pendingHebrew: Song = { ...hebrewSong, sections: undefined, raw_content: undefined };
    const markup = renderSongPage(pendingHebrew, { sheetPending: true });
    expect(markup).toContain('<p class="song-sheet-pending" dir="ltr" role="status">Loading chords…</p>');
  });
});

describe('RTL song page CSS and fonts', () => {
  it('loads Assistant weights 400-700 for Hebrew headings, hero, and bold RTL chords', () => {
    expect(indexHtml).toContain('assistant-hebrew-wght-normal.woff2');
    expect(hebrewFontCss).not.toContain('family=Assistant');
    const uiFonts = readFileSync(new URL('../../public/ui-fonts-v1/ui-fonts.css', import.meta.url), 'utf8');
    expect(uiFonts).toMatch(/font-family: 'Assistant';[^}]*font-weight: 400 700;[^}]*assistant-hebrew-wght-normal\.woff2/s);
    expect(emberCss).toMatch(/--font-ui:\s*Inter,\s*"Assistant"/);
  });

  it('gives RTL section headings clean Hebrew typography without broken letter-spacing', () => {
    const rtlHeadingBlock = emberCss.match(
      /\.sheet\.sheet\[dir="rtl"\] h3,\s*\.sheet\[dir="rtl"\] h3\.song-section-label\s*\{[^}]*\}/,
    );
    expect(rtlHeadingBlock).not.toBeNull();
    expect(rtlHeadingBlock![0]).toContain('font-family: var(--heading-font-family, "Assistant", var(--font-ui));');
    expect(rtlHeadingBlock![0]).toContain('font-weight: 600;');
    expect(rtlHeadingBlock![0]).toContain('letter-spacing: 0;');
    expect(rtlHeadingBlock![0]).toContain('text-transform: none;');
  });

  it('matches LTR chord weight in RTL and preserves chorus lyric weight parity', () => {
    const chordButtonBlock = emberCss.match(/\.sheet \.chords button\s*\{[^}]*\}/);
    expect(chordButtonBlock).not.toBeNull();
    expect(chordButtonBlock![0]).toContain('font-weight: 600;');
    expect(chordButtonBlock![0]).toContain('font-synthesis: weight;');

    // Only base .chords resets to 400 in RTL; pre lyrics inherit chorus weight 500 like LTR.
    expect(hebrewFontCss).toContain(".sheet[dir='rtl'] .chords {\n  font-weight: 400;\n}");
    expect(hebrewFontCss).not.toMatch(/hebrew-font-assistant pre[\s\S]*?font-weight:\s*400/);
  });

  it('uses logical inline-start borders, corner radii, and padding on all song sections', () => {
    const sectionStylesStart = emberCss.indexOf('.sheet.sheet section.song-section,');
    const sectionStylesEnd = emberCss.indexOf('.sheet pre {');
    expect(sectionStylesStart).toBeGreaterThan(-1);
    expect(sectionStylesEnd).toBeGreaterThan(sectionStylesStart);
    const sectionSlice = emberCss.slice(sectionStylesStart, sectionStylesEnd);

    expect(sectionSlice).toContain('border-inline-start: 2px solid rgba(255, 255, 255, 0.14);');
    expect(sectionSlice).toContain('border-start-start-radius: 0;');
    expect(sectionSlice).toContain('border-start-end-radius: 6px;');
    expect(sectionSlice).toContain('border-end-end-radius: 6px;');
    expect(sectionSlice).toContain('border-end-start-radius: 0;');
    expect(sectionSlice).toContain('padding-inline: 16px 14px;');
    expect(sectionSlice).toContain('border-inline-start-width: 3px;');
    expect(sectionSlice).toContain('padding-inline-start: 15px;');
    expect(sectionSlice).toContain('border-inline-start-color: var(--amber-accent);');
    expect(sectionSlice).toContain('border-inline-start-color: var(--indigo-accent);');
    expect(sectionSlice).toContain('border-inline-start-color: var(--terra-accent);');
    expect(sectionSlice).not.toMatch(/border-left|padding-left/);
  });

  it('aligns RTL hero title and artist right without crowding Hebrew characters', () => {
    expect(emberCss).toContain('.song-page-hero[dir="rtl"] .song-page-hero-text,');
    expect(emberCss).toContain('.song-page-hero[dir="rtl"] h1,');
    expect(emberCss).toContain('.song-page-hero[dir="rtl"] .song-page-artist');
    expect(emberCss).toMatch(/\.song-page-hero\[dir="rtl"\] h1\s*\{\s*letter-spacing:\s*0;\s*\}/);
    expect(songPageCss).not.toMatch(/\.song-page-artist\{[^}]*text-align:left/);
  });

  it('styles the bidirectional arrow-only direction indicators compactly without pill chrome', () => {
    const directionIndicatorBlock = emberCss.match(
      /\.song-section-ltr,\s*\.song-section-rtl\s*\{[^}]*\}/,
    );
    expect(directionIndicatorBlock).not.toBeNull();
    expect(directionIndicatorBlock![0]).not.toMatch(/background|border|padding/);
    expect(songPageCss).toContain(
      '.song-section-ltr,.song-section-rtl{display:inline-flex;align-items:center;flex:0 0 auto;color:var(--muted,#a5a79e);opacity:.72}',
    );
    expect(songPageCss).toContain(
      '.ltr-arrow,.rtl-arrow{display:block;flex:0 0 auto;width:12px;height:10px;overflow:visible}',
    );
    expect(songPageCss).toContain(
      '.ltr-arrow path,.rtl-arrow path{fill:none;stroke:currentColor;stroke-width:1.4;stroke-linecap:round;stroke-linejoin:round}',
    );
    expect(songPageCss).not.toContain('width:34px');
  });
});
