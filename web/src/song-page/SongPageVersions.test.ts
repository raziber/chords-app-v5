import { createElement, type ReactNode } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
vi.mock('../SongActionsMenu', () => ({ SongActionsMenu: ({ children }: { children: (close: () => void) => ReactNode }) => createElement('div', { 'data-testid': 'actions-menu' }, children(() => undefined)) }));
import { SongPage } from './SongPage';
describe('song page versions', () => {
  it('places available versions in the actions menu', () => {
    const song = { id: '1', title: 'Song', artist: 'Artist', other_versions: [{ id: 2, type: 'Chords', version: 3, tab_url: 'https://example.com' }] };
    const markup = renderToStaticMarkup(createElement(SongPage, {
      song, originalSong: song, library: { playlists: [], items: [] }, songFont: 'roboto-mono', headingFont: 'inter', displayPreferences: { lyrics: 18, chords: 22, heading: 12, chordGap: 6, lineGap: 14, headingGap: 12, sectionEnd: 26 },
      queue: { songs: [], currentIndex: -1, source: '', history: [], fallbackSongs: [] },
      onBack: () => {}, onSong: () => {}, onArtist: () => {}, onAddToQueue: () => {}, onQueueMove: () => {}, onQueueHistory: () => {}, onQueueRemove: () => {}, onQueueReorder: () => {}, onQueueClear: () => {}, onRefresh: () => {}, onError: () => {}, onSavePersonal: async () => {}, onRestoreOriginal: async () => {}, onSubmitCorrection: async () => {},
    }));
    expect(markup).toMatch(/data-testid="actions-menu"[^>]*>.*Versions \(1\).*Chords . v3/);
    expect(markup).not.toContain('<details class="versions">');
  });
});

