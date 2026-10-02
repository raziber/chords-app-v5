import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it } from 'vitest';
import { availableSongFilters, EMPTY_SONG_FILTERS, filterAndSortSongs, SongListControls } from './songListView';
import type { Song } from './types';

const songs: Song[] = [
  { id: '1', title: 'Zulu', artist: 'Beta', tonality: 'G', tuning: 'Standard', bpm: 120 },
  { id: '2', title: 'Alpha', artist: 'Alpha', tonality: 'C', tuning: 'Drop D', bpm: 90 },
  { id: '3', title: 'Missing metadata', artist: 'Beta' },
];

describe('song list view', () => {
  it('preserves source order by default and sorts without mutating it', () => {
    expect(filterAndSortSongs(songs, 'default', EMPTY_SONG_FILTERS)).toBe(songs);
    expect(filterAndSortSongs(songs, 'title', EMPTY_SONG_FILTERS).map(song => song.id)).toEqual(['2', '3', '1']);
    expect(filterAndSortSongs(songs, 'bpm', EMPTY_SONG_FILTERS).map(song => song.id)).toEqual(['2', '1', '3']);
    expect(songs.map(song => song.id)).toEqual(['1', '2', '3']);
  });

  it('combines exact metadata filters case-insensitively', () => {
    expect(filterAndSortSongs(songs, 'default', { ...EMPTY_SONG_FILTERS, artist: ' beta ', key: 'g', tuning: 'STANDARD' }).map(song => song.id)).toEqual(['1']);
    expect(filterAndSortSongs(songs, 'artist', { ...EMPTY_SONG_FILTERS, artist: 'Beta' }).map(song => song.id)).toEqual(['3', '1']);
  });

  it('searches within a song list by title and artist alongside metadata filters', () => {
    expect(filterAndSortSongs(songs, 'default', { ...EMPTY_SONG_FILTERS, search: 'Zulu' }).map(song => song.id)).toEqual(['1']);
    expect(filterAndSortSongs(songs, 'default', { ...EMPTY_SONG_FILTERS, search: 'alpha' }).map(song => song.id)).toEqual(['2']);
  });

  it('offers only populated metadata and renders sorting plus useful filters', () => {
    expect(availableSongFilters(songs)).toEqual({ artists: ['Alpha', 'Beta'], keys: ['C', 'G'], tunings: ['Drop D', 'Standard'] });
    const markup = renderToStaticMarkup(createElement(SongListControls, { songs, sort: 'default', filters: EMPTY_SONG_FILTERS, defaultSortLabel: 'Playlist order', onSort: () => undefined, onFilters: () => undefined }));
    expect(markup).toContain('Playlist order');
    expect(markup).toContain('aria-label="Search in songs"');
    expect(markup).toContain('Artist A–Z');
    expect(markup).toContain('Key A–Z');
    expect(markup).toContain('BPM low–high');
    expect(markup).toContain('aria-label="Filter by artist"');
    expect(markup).toContain('aria-label="Filter by key"');
    expect(markup).toContain('aria-label="Filter by tuning"');
  });

  it('keeps search available on a one-artist list when metadata filters cannot narrow it', () => {
    const artistSongs = [{ id: '1', title: 'One', artist: 'Artist' }, { id: '2', title: 'Two', artist: 'Artist' }];
    const markup = renderToStaticMarkup(createElement(SongListControls, { songs: artistSongs, sort: 'default', filters: EMPTY_SONG_FILTERS, defaultSortLabel: 'Relevance', onSort: () => undefined, onFilters: () => undefined }));
    expect(markup).toContain('aria-label="Search in songs"');
    expect(markup).not.toContain('aria-label="Filter by artist"');
  });
});
