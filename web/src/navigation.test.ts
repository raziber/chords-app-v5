import { describe, expect, it, vi } from 'vitest';
import { captureListPosition, catalogPlaylistHistoryState, keepsLibraryMounted, keepsSearchMounted, playlistHistoryState, restoredListScrollY, scrollPageToPosition, scrollPageToTop, usesLoadedSong } from './navigation';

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

  it('resets the page viewport for a newly opened song', () => {
    const scrollTo = vi.fn();

    scrollPageToTop({ scrollTo });

    expect(scrollTo).toHaveBeenCalledWith({ top: 0, left: 0, behavior: 'auto' });
  });

  it('restores the saved viewport only for the list that opened the song', () => {
    const snapshot = captureListPosition('home', 840);
    const scrollTo = vi.fn();

    expect(restoredListScrollY(snapshot, 'home')).toBe(840);
    expect(restoredListScrollY(snapshot, 'library')).toBeUndefined();
    expect(captureListPosition('library', -20).scrollY).toBe(0);
    scrollPageToPosition(840, { scrollTo });
    expect(scrollTo).toHaveBeenCalledWith({ top: 840, left: 0, behavior: 'auto' });
  });

  it('does not send an already parsed numeric Tab4U song through UG ingestion', () => {
    expect(usesLoadedSong({ id: '241', title: 'Song', artist: 'Artist', source_url: 'https://www.tab4u.com/tabs/songs/241_song.html', search_source: 'tab4u', sections: [{ name: 'Verse', lines: [] }] }, false)).toBe(true);
    expect(usesLoadedSong({ id: '241', title: 'Song', artist: 'Artist', source_url: 'https://www.tab4u.com/tabs/songs/241_song.html', search_source: 'tab4u' }, false)).toBe(false);
    expect(usesLoadedSong({ id: '241', title: 'Song', artist: 'Artist', source_url: 'https://tabs.ultimate-guitar.com/tab/a/song-241', search_source: 'ultimate-guitar' }, false)).toBe(false);
  });
});
