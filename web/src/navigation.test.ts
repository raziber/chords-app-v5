import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { catalogPlaylistHistoryState, initialViewFromLocation, keepsLibraryMounted, keepsSearchMounted, playlistHistoryState, scrollPageToTop, sharedPlaylistHistoryState, sharedPlaylistIdFromLocation, usesLoadedSong, loadSongForReader } from './navigation';

const emberCss: string = readFileSync(new URL('./ember.css', import.meta.url), 'utf8');
const mainSource: string = readFileSync(new URL('./main.tsx', import.meta.url), 'utf8');

describe('reader back navigation', () => {
  it('keeps the search state mounted while reading a song opened from it', () => {
    expect(keepsSearchMounted('home', 'library')).toBe(true);
    expect(keepsSearchMounted('reader', 'home')).toBe(true);
  });

  it('does not mount search behind unrelated screens', () => {
    expect(keepsSearchMounted('reader', 'library')).toBe(false);
    expect(keepsSearchMounted('library', 'home')).toBe(false);
  });

  it('keeps the library state mounted while reading a song opened from it', () => {
    expect(keepsLibraryMounted('library', 'home')).toBe(true);
    expect(keepsLibraryMounted('reader', 'library')).toBe(true);
  });

  it('does not mount the library behind unrelated screens', () => {
    expect(keepsLibraryMounted('reader', 'home')).toBe(false);
    expect(keepsLibraryMounted('home', 'library')).toBe(false);
  });

  it('represents a playlist as its own browser history entry', () => {
    expect(playlistHistoryState('empty-playlist')).toEqual({ view: 'library', playlistId: 'empty-playlist' });
  });

  it('represents a curated playlist as a home history entry', () => {
    expect(catalogPlaylistHistoryState('decades')).toEqual({ view: 'home', catalogPlaylistId: 'decades' });
  });

  it('preserves the exact shared playlist identifier in a share URL and history entry', () => {
    const shareId = 'share/id?edition=1';
    const hash = `#shared=${encodeURIComponent(shareId)}`;

    expect(sharedPlaylistIdFromLocation(hash)).toBe(shareId);
    expect(sharedPlaylistHistoryState(shareId)).toEqual({ view: 'library', sharedPlaylistId: shareId });
  });

  it('ignores malformed shared playlist URLs', () => {
    expect(sharedPlaylistIdFromLocation('#shared=%E0%A4%A')).toBeUndefined();
    expect(sharedPlaylistIdFromLocation('#library')).toBeUndefined();
  });

  it('resets the page viewport for a newly opened song', () => {
    const scrollTo = vi.fn();

    scrollPageToTop({ scrollTo });

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' });
  });

  it('does not send an already parsed numeric Tab4U song through UG ingestion', () => {
    expect(usesLoadedSong({ id: '241', title: 'Song', artist: 'Artist', source_url: 'https://www.tab4u.com/tabs/songs/241_song.html', search_source: 'tab4u', sections: [{ name: 'Verse', lines: [] }] }, false)).toBe(true);
    expect(usesLoadedSong({ id: '241', title: 'Song', artist: 'Artist', source_url: 'https://www.tab4u.com/tabs/songs/241_song.html', search_source: 'tab4u' }, false)).toBe(false);
    expect(usesLoadedSong({ id: '241', title: 'Song', artist: 'Artist', source_url: 'https://tabs.ultimate-guitar.com/tab/a/song-241', search_source: 'ultimate-guitar' }, false)).toBe(false);
  });
  it('resolves a stored placeholder through its provider, but opens stored content directly', async () => {
    const source_url = 'https://www.tab4u.com/tabs/songs/241_song.html';
    const placeholder = { id: 'id', title: 'Song', artist: 'Artist', source_url };
    const full = { ...placeholder, sections: [{ name: 'Verse', lines: [] }] };
    const services = { song: vi.fn().mockResolvedValueOnce(placeholder).mockResolvedValueOnce(full), songFromSource: vi.fn().mockResolvedValue(full) };
    const card = { id: 'id', title: 'Song', artist: 'Artist', search_source: 'catalog' as const };
    await expect(loadSongForReader(card, false, services)).resolves.toEqual(full);
    expect(services.songFromSource).toHaveBeenCalledTimes(1);
    await expect(loadSongForReader(card, false, services)).resolves.toEqual(full);
    expect(services.songFromSource).toHaveBeenCalledTimes(1);
  });

});

describe('left navigation rail', () => {
  it('excludes the brand button from nav hover fills and gates nav hover styles to fine pointers', () => {
    expect(emberCss).toMatch(
      /@media \(hover: hover\) and \(pointer: fine\)\s*\{\s*\.nav > button:not\(\.nav-brand\):hover,\s*\.nav-account \.account-menu-button:hover\s*\{/,
    );
    expect(emberCss).not.toContain('.nav-brand:hover');
    expect(emberCss).toMatch(
      /\.nav > button\.nav-brand\s*\{[^}]*width:\s*auto;[^}]*color:\s*var\(--ink-bright\);/,
    );
    expect(mainSource).toContain('className="nav-brand" aria-label="Chords home" onClick={onHome}');
  });

  it('resolves top-level views from URL hash including #create', () => {
    expect(initialViewFromLocation('#create')).toBe('create');
    expect(initialViewFromLocation('#library')).toBe('library');
    expect(initialViewFromLocation('#tuner')).toBe('tuner');
    expect(initialViewFromLocation('#settings')).toBe('settings');
    expect(initialViewFromLocation('#shared=abc')).toBe('library');
    expect(initialViewFromLocation('')).toBe('home');
  });

  it('includes the Create entry alongside Home, Library, and Tuner in navigation', () => {
    expect(mainSource).toContain("['create',<CreateIcon />,'Create']");
    expect(mainSource).toContain("view === 'create'");
  });

  it('hides Create from the mobile bottom bar but keeps it in the desktop sidebar', () => {
    expect(mainSource).toContain("nav-item-create");
    expect(emberCss).toMatch(/@media \(max-width: 767px\) \{[\s\S]*?main \.nav > button\.nav-item-create,[\s\S]*?display: none;/);
    expect(emberCss.match(/nav-item-create/g)).toHaveLength(1);
  });

  it('omits the removed active sheet button and its unused props and CSS', () => {
    expect(mainSource).not.toContain('nav-active-sheet');
    expect(mainSource).not.toContain('Active sheet');
    expect(mainSource).not.toContain('activeSong');
    expect(mainSource).not.toContain('onOpenSong');
    expect(emberCss).not.toContain('nav-active-sheet');
  });
});
