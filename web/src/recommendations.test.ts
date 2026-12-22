import { describe, expect, it } from 'vitest';
import { buildHomeSuggestions, recommendSimilarSongs } from './recommendations';
import type { Playlist, Song } from './types';

const song = (id: string, artist = 'Artist'): Song => ({ id, title: `Song ${id}`, artist, type: 'Chords', tuning: 'Standard', tonality: 'C' });
const likedPlaylist: Playlist = { id: 'liked', name: 'Liked Songs', kind: 'liked' };

describe('similar song recommendations', () => {
  it('balances familiar saved songs against songs the listener has not played', () => {
    const current = song('current');
    const known = song('known', 'Other Artist');
    const newSong = song('new', 'New Artist');
    const candidates = [known, newSong];
    const context = { history: [], playlistItems: [{ playlist_id: 'liked', song_id: 'known' }], discovery: 0, discoverySongIds: ['known', 'new'] };

    expect(recommendSimilarSongs(current, candidates, context).map(item => item.id)).toEqual(['known', 'new']);
    expect(recommendSimilarSongs(current, candidates, { ...context, discovery: 100 }).map(item => item.id)).toEqual(['new', 'known']);
  });

  it('includes songs from a shared playlist, excludes unrelated songs, and omits the current song', () => {
    const current = song('current');
    const shared = song('shared', 'Different Artist');
    const unrelated = song('unrelated', 'Another Artist');
    const ranked = recommendSimilarSongs(current, [current, shared, unrelated], {
      history: [], playlistItems: [{ playlist_id: 'set-list', song_id: 'current' }, { playlist_id: 'set-list', song_id: 'shared' }], discovery: 100,
    });

    expect(ranked.map(item => item.id)).toEqual(['shared']);
  });
  it('keeps same-artist songs in their own section and discovers outside the library', () => {
    const current = song('current');
    const more = song('more');
    const different = song('catalog', 'Different Artist');
    expect(recommendSimilarSongs(current, [current, more, different], {
      history: [], playlistItems: [], discovery: 50, discoverySongIds: ['current', 'more', 'catalog'],
    }).map(item => item.id)).toEqual(['catalog']);
  });

  it('uses curated artist connections even when the current version is absent', () => {
    const current = song('external');
    const anchor = song('catalog-anchor');
    const shared = song('shared', 'Related Artist');
    expect(recommendSimilarSongs(current, [anchor, shared], {
      history: [], playlistItems: [{ playlist_id: 'catalog:collection', song_id: 'catalog-anchor' }, { playlist_id: 'catalog:collection', song_id: 'shared' }], discovery: 50,
    }).map(item => item.id)).toEqual(['shared']);
  });
});

describe('home suggestions', () => {
  it('combines history, saved songs, and recommendations into one deduped list without drafts', () => {
    const recent = { ...song('recent', 'Artist A'), source_url: 'https://tabs.ultimate-guitar.com/tab/a/recent-1' };
    const duplicateByUrl = { ...song('recent-copy', 'Artist A'), title: 'Song recent', source_url: 'https://tabs.ultimate-guitar.com/tab/a/recent-1#top' };
    const saved = song('saved', 'Artist B');
    const duplicateByTitle = { ...song('saved-alt', 'artist b'), title: ' song saved ' };
    const draft: Song = { ...song('draft-1', 'Me'), status: 'draft' };
    const recommended = song('rec-1', 'Artist C');

    const suggested = buildHomeSuggestions({
      history: [recent, recent],
      librarySongs: [duplicateByUrl, saved, draft],
      playlists: [likedPlaylist],
      libraryItems: [
        { playlist_id: 'liked', song_id: 'saved' },
        { playlist_id: 'liked', song_id: 'recent-copy' },
      ],
      discovery: 50,
      pool: {
        songs: [duplicateByTitle, recommended],
        items: [
          { playlist_id: 'catalog:mix', song_id: 'recent' },
          { playlist_id: 'catalog:mix', song_id: 'rec-1' },
        ],
      },
    });

    expect(suggested.map(item => item.id)).toEqual(['recent', 'rec-1', 'saved']);
  });

  it('adjusts the familiar vs discovery balance based on discovery preference', () => {
    const history = [song('h1', 'Artist H1'), song('h2', 'Artist H2'), song('h3', 'Artist H3'), song('h4', 'Artist H4')];
    const poolSongs = [song('r1', 'Artist R1'), song('r2', 'Artist R2'), song('r3', 'Artist R3'), song('r4', 'Artist R4')];
    const poolItems = [
      { playlist_id: 'catalog:mix', song_id: 'h1' },
      ...poolSongs.map(item => ({ playlist_id: 'catalog:mix', song_id: item.id })),
    ];

    const familiar = buildHomeSuggestions({
      history,
      librarySongs: [],
      playlists: [],
      libraryItems: [],
      discovery: 0,
      pool: { songs: poolSongs, items: poolItems },
      limit: 6,
    });
    const discovery = buildHomeSuggestions({
      history,
      librarySongs: [],
      playlists: [],
      libraryItems: [],
      discovery: 100,
      pool: { songs: poolSongs, items: poolItems },
      limit: 6,
    });

    expect(familiar[0].id).toBe('h1');
    expect(familiar.filter(item => item.id.startsWith('h')).length).toBe(4);
    expect(discovery[0].id.startsWith('r')).toBe(true);
    expect(discovery.filter(item => item.id.startsWith('r')).length).toBe(4);
  });

  it('falls back cleanly to popular catalog songs when personal data is empty, or empty when nothing exists', () => {
    expect(buildHomeSuggestions({ history: [], librarySongs: [], playlists: [], libraryItems: [] })).toEqual([]);

    const catalogOnly = buildHomeSuggestions({
      history: [],
      librarySongs: [],
      playlists: [],
      libraryItems: [],
      pool: {
        songs: [
          { ...song('low', 'Artist A'), votes: 5 },
          { ...song('high', 'Artist B'), votes: 250 },
        ],
        items: [],
      },
    });
    expect(catalogOnly.map(item => item.id)).toEqual(['high', 'low']);
  });
});
