import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';

vi.mock('./api', () => ({ api: {} }));

import { LibraryScreen } from './LibraryScreen';

const emberCss: string = readFileSync(new URL('./ember.css', import.meta.url), 'utf8');
const searchLibraryCss: string = readFileSync(new URL('./search-library.css', import.meta.url), 'utf8');

const wideScreenBlock = emberCss.match(/@media \(min-width: 768px\)\s*\{\s*\.library-screen,[\s\S]*?\n\}/)?.[0] ?? '';
const wideHoverBlock = emberCss.match(
  /@media \(min-width: 768px\) and \(hover: hover\) and \(pointer: fine\)\s*\{[\s\S]*?\n\}/,
)?.[0] ?? '';

describe('wide-screen content constraints and responsive grids', () => {
  it('defines bounded content, list, and settings width tokens', () => {
    expect(emberCss).toContain('--content-max-width: 1160px;');
    expect(emberCss).toContain('--list-max-width: 920px;');
    expect(emberCss).toContain('--settings-max-width: 760px;');
  });

  it('caps and centers the unified desktop page shell and playlist detail surface', () => {
    expect(wideScreenBlock).not.toBe('');
    expect(wideScreenBlock).toMatch(
      /\.library-screen,\s*\.artist-page,\s*\.home-stage > \.song-page-body,\s*\.tuner-page,\s*\.create-song-page,\s*\.settings\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*var\(--content-max-width\);[^}]*margin-inline:\s*auto;/,
    );
    expect(wideScreenBlock).toMatch(
      /\.playlist-detail\s*\{[^}]*width:\s*100%;[^}]*max-width:\s*var\(--list-max-width\);[^}]*margin-inline:\s*auto;/,
    );
  });

  it('lays out library playlists in a two-column desktop grid and saved artists in a capped grid while leaving mobile single-column', () => {
    expect(searchLibraryCss).not.toMatch(/\.playlist-grid\s*\{[^}]*grid-template-columns/);
    expect(emberCss).toMatch(
      /\.library-screen \.playlist-grid\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);\s*\}/,
    );
    expect(wideScreenBlock).toMatch(
      /\.library-screen \.playlist-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);[^}]*gap:\s*14px;[^}]*align-items:\s*stretch;/,
    );
    expect(wideScreenBlock).toMatch(
      /\.library-screen \.playlist-card\s*\{[^}]*min-width:\s*0;[^}]*background:\s*var\(--surface\);[^}]*border:\s*1px solid var\(--border-subtle\);/,
    );
    expect(wideScreenBlock).toMatch(
      /\.library-screen section > ul\s*\{[^}]*display:\s*grid;[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(min\(100%,\s*320px\),\s*1fr\)\);/,
    );
    expect(wideHoverBlock).toMatch(
      /\.library-screen \.playlist-card:hover,\s*\.library-screen section > ul li:hover\s*\{[^}]*background:\s*var\(--surface-hover\);[^}]*border-color:\s*var\(--border-strong\);/,
    );
  });

  it('uses a responsive two-column ceiling for home suggested and artist song lists without changing playlist detail rows', () => {
    expect(wideScreenBlock).toMatch(
      /\.home-song-list \.song-list,\s*\.artist-page \.song-list\s*\{[^}]*grid-template-columns:\s*repeat\(auto-fill,\s*minmax\(min\(100%,\s*420px\),\s*1fr\)\);[^}]*column-gap:\s*16px;/,
    );
    expect(wideScreenBlock).not.toContain('.playlist-detail .song-list');
  });

  it('keeps playlist text single-line, truncated, and bidi-safe for RTL Hebrew playlist names', () => {
    expect(emberCss).toMatch(
      /\.playlist-open > span:last-of-type\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\);[^}]*min-width:\s*0;/,
    );
    expect(emberCss).toMatch(
      /\.playlist-open strong,\s*\.playlist-open small\s*\{[^}]*overflow:\s*hidden;[^}]*text-overflow:\s*ellipsis;[^}]*white-space:\s*nowrap;[^}]*unicode-bidi:\s*plaintext;/,
    );

    const markup = renderToStaticMarkup(createElement(LibraryScreen, {
      data: {
        playlists: [
          { id: 'beach', name: 'Beach', description: 'Acoustic coastal favorites', kind: 'user' as const },
          { id: 'hebrew', name: 'שירי שבת (2025)', description: 'פלייליסט עברי', kind: 'user' as const },
        ],
        items: [{ playlist_id: 'hebrew', song_id: 's1' }],
        songs: [{ id: 's1', title: 'אקדח', artist: 'אביתר בנאי' }],
      },
      refresh: () => undefined,
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      openPlaylist: () => undefined,
      closePlaylist: () => undefined,
    }));

    expect(markup).toContain('class="playlist-grid"');
    expect(markup).toContain('class="playlist-card"');
    expect(markup).toContain('class="playlist-open"');
    expect(markup).toContain('Liked Songs');
    expect(markup).toContain('Beach');
    expect(markup).toContain('Acoustic coastal favorites');
    expect(markup).toContain('שירי שבת (2025)');
    expect(markup).toContain('פלייליסט עברי');
    expect(markup).toContain('1 song');
    expect(markup).toContain('aria-label="Actions for שירי שבת (2025)"');
  });

  it('preserves the full-width song-page rail layout', () => {
    expect(emberCss).toMatch(/\.content:has\(\.song-page-layout\)\s*\{[^}]*max-width:\s*none;/);
    expect(emberCss).toMatch(
      /@media \(min-width: 1024px\)\s*\{[\s\S]*\.song-page-layout\.stage-shell\s*\{[^}]*grid-template-columns:\s*minmax\(0,\s*1fr\)\s+var\(--song-rail-width\);[^}]*grid-template-areas:\s*"body rail";/,
    );
    const songPageBodyMatches = wideScreenBlock.match(/[^\n]*\.song-page-body[^\n]*/g) ?? [];
    expect(songPageBodyMatches.length).toBeGreaterThan(0);
    for (const line of songPageBodyMatches) {
      expect(line).toContain('.home-stage > .song-page-body');
    }
  });
});
