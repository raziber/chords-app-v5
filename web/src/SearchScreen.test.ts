import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({ api: {}, isDemo: false }));

import { groupSongResults, liveSearchFailureMessage, liveSearchProvider, matchingArtists, mergeUniqueSongs, normalizedSourceUrl, SearchScreen, SearchSongCard, showHomeSongSection, songGroupKey, ultimateGuitarSearchUrl } from './SearchScreen';
import type { Song } from './types';

const song = (id: string): Song => ({ id, title: id, artist: 'Artist' });

describe('mergeUniqueSongs', () => {
  it('deduplicates both existing songs and duplicates within the incoming page', () => {
    expect(mergeUniqueSongs([song('a')], [song('a'), song('b'), song('b'), song('c')]).map((item) => item.id)).toEqual(['a', 'b', 'c']);
  });

  it('keeps the cached result when a live UG result has the same normalized source URL', () => {
    const cached = { ...song('aws-hash'), source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-chords-12/' };
    const live = { ...song('12'), source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-chords-12#comments' };
    expect(mergeUniqueSongs([cached], [live])).toEqual([cached]);
    expect(normalizedSourceUrl(cached.source_url)).toBe(normalizedSourceUrl(live.source_url));
  });

  it('deduplicates Tab4U URLs using the same source-neutral identity', () => {
    const cached = { ...song('cached'), source_url: 'https://www.tab4u.com/tabs/songs/241_song.html#x' };
    const live = { ...song('241'), source_url: 'https://www.tab4u.com/tabs/songs/241_song.html' };
    expect(mergeUniqueSongs([cached], [live])).toEqual([cached]);
  });

  it('canonicalizes source URLs by removing tracking parameters, sorting query keys, and stripping fragments', () => {
    expect(normalizedSourceUrl('https://tabs.ultimate-guitar.com/tab/artist/song/?z=last&utm_source=mail&b=two&app=web&ref=search&a=one#comments'))
      .toBe('https://tabs.ultimate-guitar.com/tab/artist/song?a=one&b=two&z=last');
  });
});

describe('groupSongResults', () => {
  it('collapses UG versions and chooses the most-voted one as the primary result', () => {
    const chords = { ...song('1'), title: 'Thinking Out Loud', type: 'Chords', votes: 12, source_url: 'https://tabs.ultimate-guitar.com/tab/ed-sheeran/thinking-out-loud-chords-1' };
    const tab = { ...song('2'), title: 'Thinking Out Loud', type: 'Tab', votes: 80, source_url: 'https://tabs.ultimate-guitar.com/tab/ed-sheeran/thinking-out-loud-ver-3-tab-2' };
    const ukulele = { ...song('3'), title: 'Thinking Out Loud', type: 'Ukulele', votes: 5, source_url: 'https://tabs.ultimate-guitar.com/tab/ed-sheeran/thinking-out-loud-ukulele-3' };

    const [group] = groupSongResults([chords, tab, ukulele]);

    expect(group.primary).toBe(tab);
    expect(group.variants).toEqual([tab, chords, ukulele]);
    expect(songGroupKey(chords)).toBe(songGroupKey(tab));
  });

  it('keeps the first occurrence order between different songs', () => {
    const beta = { ...song('b'), votes: 1 };
    const alpha = { ...song('a'), votes: 999 };
    expect(groupSongResults([beta, alpha]).map(group => group.primary.id)).toEqual(['b', 'a']);
  });

  it('keeps only catalog versions when the same song is also found live', () => {
    const catalog = { ...song('db-id'), title: 'Thinking Out Loud', artist: 'Ed Sheeran', votes: 4, search_source: 'catalog' as const };
    const live = { ...song('ug-id'), title: ' Thinking  Out Loud ', artist: 'ED SHEERAN', votes: 900, type: 'Chords', source_url: 'https://tabs.ultimate-guitar.com/tab/ed-sheeran/thinking-out-loud-chords-123', search_source: 'ultimate-guitar' as const };

    expect(groupSongResults([catalog, live])).toEqual([{ primary: catalog, variants: [catalog] }]);
    expect(songGroupKey(catalog)).toBe(songGroupKey(live));
  });
});

describe('artist search results', () => {
  it('returns distinct matching artists with an exact match first', () => {
    const results = [song('1'), { ...song('2'), artist: 'Artist Collective' }, { ...song('3'), artist: 'artist' }, { ...song('4'), artist: 'Unrelated' }];

    expect(matchingArtists(results, ' ARTIST ')).toEqual(['Artist', 'Artist Collective']);
  });

  it('renders the artist name on a song card as a direct button', () => {
    const item = { ...song('1'), title: 'Song title', artist: 'Clickable Artist', tonality: 'Am', search_source: 'ultimate-guitar' as const };
    const markup = renderToStaticMarkup(createElement(SearchSongCard, {
      group: { primary: item, variants: [item] },
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      playlists: [],
      refreshLibrary: () => undefined,
      onError: () => undefined,
    }));

    expect(markup).toContain('class="song-card-artist"');
    expect(markup).toContain('>Clickable Artist</button>');
    expect(markup).toContain('class="song-card-open" tabindex="-1" aria-hidden="true"');
    expect(markup).toContain('<div class="song-card-info"><div class="song-card-title-wrap"><button type="button" class="song-card-title" aria-label="Open Song title">Song title</button></div><div class="song-card-meta"><button type="button" class="song-card-artist">Clickable Artist</button>');
    expect(markup).toContain('class="meta-badge">Am</span>');
    expect(markup).toContain('aria-label="Actions for Song title"');
  });
});

describe('ultimateGuitarSearchUrl', () => {
  it('builds an outbound title search URL with an encoded, trimmed query', () => {
    expect(ultimateGuitarSearchUrl('  Hello & Goodbye /  ')).toBe(
      'https://www.ultimate-guitar.com/search.php?search_type=title&value=Hello%20%26%20Goodbye%20%2F',
    );
  });
});

describe('liveSearchProvider', () => {
  it('routes Hebrew searches to Tab4U and other searches to Ultimate Guitar', () => {
    expect(liveSearchProvider('אקדח')).toBe('tab4u');
    expect(liveSearchProvider('Wonderwall')).toBe('ultimate-guitar');
  });
});

describe('home song section', () => {
  it('stays hidden until there is a search, a song, or a status to show', () => {
    expect(showHomeSongSection('', 0, false, false)).toBe(false);
    expect(showHomeSongSection('  ', 0, false, false)).toBe(false);
    expect(showHomeSongSection('lucky', 0, false, false)).toBe(true);
    expect(showHomeSongSection('', 3, false, false)).toBe(true);
    expect(showHomeSongSection('', 0, true, false)).toBe(true);
    expect(showHomeSongSection('', 0, false, true)).toBe(true);
  });
});

describe('home Suggested section', () => {
  it('renders a single deduped Suggested section above Playlists and omits Jump back in and Saved songs', () => {
    const recentSong: Song = { id: 'song-1', title: 'Hallelujah', artist: 'Jeff Buckley' };
    const savedSong: Song = { id: 'song-2', title: 'Blackbird', artist: 'The Beatles' };
    const markup = renderToStaticMarkup(createElement(SearchScreen, {
      query: '',
      onQueryChange: () => undefined,
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      playlists: [{ id: 'liked', name: 'Liked Songs', kind: 'liked' }],
      librarySongs: [recentSong, savedSong],
      libraryItems: [
        { playlist_id: 'liked', song_id: 'song-1' },
        { playlist_id: 'liked', song_id: 'song-2' },
      ],
      history: [recentSong, recentSong],
      refreshLibrary: () => undefined,
      onError: () => undefined,
      openPlaylist: () => undefined,
      closePlaylist: () => undefined,
    }));

    expect(markup).toContain('<h2 id="suggested-home-title">Suggested</h2>');
    expect(markup).not.toContain('Jump back in');
    expect(markup).not.toContain('Saved songs');
    expect(markup).toContain('<h2 id="curated-playlists-title">Playlists</h2>');
    expect(markup.indexOf('Suggested')).toBeLessThan(markup.indexOf('Playlists'));
    // Deduplicated: Hallelujah appears once across history + saved.
    expect(markup.match(/aria-label="Open Hallelujah"/g)?.length).toBe(1);
    expect(markup.match(/aria-label="Open Blackbird"/g)?.length).toBe(1);
  });

  it('omits Suggested when there are no songs to suggest or while searching', () => {
    const emptyMarkup = renderToStaticMarkup(createElement(SearchScreen, {
      query: '',
      onQueryChange: () => undefined,
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      playlists: [],
      librarySongs: [],
      libraryItems: [],
      history: [],
      refreshLibrary: () => undefined,
      onError: () => undefined,
      openPlaylist: () => undefined,
      closePlaylist: () => undefined,
    }));
    expect(emptyMarkup).not.toContain('Suggested');
    expect(emptyMarkup).toContain('<h2 id="curated-playlists-title">Playlists</h2>');

    const searchingMarkup = renderToStaticMarkup(createElement(SearchScreen, {
      query: 'hallelujah',
      onQueryChange: () => undefined,
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      playlists: [{ id: 'liked', name: 'Liked Songs', kind: 'liked' }],
      librarySongs: [{ id: 'song-1', title: 'Hallelujah', artist: 'Jeff Buckley' }],
      libraryItems: [{ playlist_id: 'liked', song_id: 'song-1' }],
      history: [{ id: 'song-1', title: 'Hallelujah', artist: 'Jeff Buckley' }],
      refreshLibrary: () => undefined,
      onError: () => undefined,
      openPlaylist: () => undefined,
      closePlaylist: () => undefined,
    }));
    expect(searchingMarkup).not.toContain('suggested-home-title');
  });
});

describe('liveSearchFailureMessage', () => {
  it('does not claim a query has no matches when only the catalog completed', () => {
    expect(liveSearchFailureMessage(true)).toBe(
      'Ultimate Guitar search is unavailable right now. Try the direct UG link below.',
    );
    expect(liveSearchFailureMessage(false)).toBe(
      'Search is unavailable right now. Try the direct UG link below.',
    );
  });
});

describe('canonical chords and generative covers in SearchScreen', () => {
  it('canonicalizes top-result chord chips and renders generative artist covers', () => {
    const source: string = readFileSync(new URL('./SearchScreen.tsx', import.meta.url), 'utf8');
    expect(source).toContain('displayChordName(name)');
    expect(source).toContain('<ArtistCover artist={artist} className="artist-result-avatar" />');
  });
});
