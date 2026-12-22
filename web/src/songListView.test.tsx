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

  it('flips direction and sorts by popularity with unknown votes last', () => {
    const voted: Song[] = [
      { id: '1', title: 'Zulu', artist: 'Beta', bpm: 120, votes: 10 },
      { id: '2', title: 'Alpha', artist: 'Alpha', bpm: 90, votes: 500 },
      { id: '3', title: 'Missing metadata', artist: 'Beta' },
      { id: '4', title: 'Mid', artist: 'Beta', bpm: 100, votes: 0 },
    ];
    expect(filterAndSortSongs(voted, 'title', EMPTY_SONG_FILTERS, 'desc').map(song => song.id)).toEqual(['1', '3', '4', '2']);
    expect(filterAndSortSongs(voted, 'bpm', EMPTY_SONG_FILTERS, 'desc').map(song => song.id)).toEqual(['1', '4', '2', '3']);
    expect(filterAndSortSongs(voted, 'popularity', EMPTY_SONG_FILTERS).map(song => song.id)).toEqual(['2', '1', '4', '3']);
    expect(filterAndSortSongs(voted, 'popularity', EMPTY_SONG_FILTERS, 'asc').map(song => song.id)).toEqual(['4', '1', '2', '3']);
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
    expect(availableSongFilters(songs)).toEqual({ artists: ['Alpha', 'Beta'], keys: ['C', 'G'], tunings: ['Drop D', 'Standard'], sources: ['catalog'], types: [] });
    const markup = renderToStaticMarkup(createElement(SongListControls, { songs, sort: 'default', filters: EMPTY_SONG_FILTERS, defaultSortLabel: 'Playlist order', onSort: () => undefined, onFilters: () => undefined }));
    expect(markup).toContain('aria-label="Sort songs"');
    expect(markup).not.toContain('>Filters');
    expect(markup).toContain('aria-label="Filters"');
    expect(markup).toContain('aria-label="Search in songs"');
    expect(markup).not.toContain('Artist A–Z'); // sort options live in the icon menu
    expect(markup).not.toContain('Key A–Z');
    expect(markup).not.toContain('BPM low–high');
    expect(markup).toContain('aria-label="Filter by artist"');
    expect(markup).toContain('aria-label="Filter by key"');
    expect(markup).toContain('aria-label="Filter by tuning"');
  });

  it('shows the filter section on an artist list with no useful metadata facets', () => {
    const artistSongs = [{ id: '1', title: 'One', artist: 'Artist' }, { id: '2', title: 'Two', artist: 'Artist' }];
    const markup = renderToStaticMarkup(createElement(SongListControls, { songs: artistSongs, sort: 'default', filters: EMPTY_SONG_FILTERS, defaultSortLabel: 'Relevance', onSort: () => undefined, onFilters: () => undefined, showEmptyFilters: true }));
    expect(markup).toContain('aria-label="Search in songs"');
    expect(markup).toContain('aria-label="Filter songs"');
    expect(markup).toContain('No filters available for these songs.');
    expect(markup).not.toContain('aria-label="Filter by artist"');
  });

  it('summarizes active filters and counts matching loaded songs', () => {
    const markup = renderToStaticMarkup(createElement(SongListControls, { songs, sort: 'default', filters: { ...EMPTY_SONG_FILTERS, artist: 'Beta', key: 'G' }, defaultSortLabel: 'Playlist order', onSort: () => undefined, onFilters: () => undefined }));
    expect(markup).toContain('Remove artist filter: Beta');
    expect(markup).toContain('Remove key filter: G');
    expect(markup).toContain('1 of 3 loaded songs');
    expect(markup).toContain('Clear filters');
  });

  it('filters a single artist by provider and song type', () => {
    const artistSongs: Song[] = [
      { id: '1', title: 'Perfect', artist: 'Ed Sheeran', search_source: 'ultimate-guitar', type: 'Chords' },
      { id: '2', title: 'Shape of You', artist: 'Ed Sheeran', search_source: 'tab4u', type: 'Tab' },
      { id: '3', title: 'Photograph', artist: 'Ed Sheeran', search_source: 'catalog', source_attributions: ['catalog', 'ultimate-guitar'], type: 'Chords' },
    ];
    expect(filterAndSortSongs(artistSongs, 'default', { ...EMPTY_SONG_FILTERS, source: 'ultimate-guitar' }).map(song => song.id)).toEqual(['1', '3']);
    expect(filterAndSortSongs(artistSongs, 'default', { ...EMPTY_SONG_FILTERS, source: 'tab4u', type: 'Tab' }).map(song => song.id)).toEqual(['2']);
    const markup = renderToStaticMarkup(createElement(SongListControls, { songs: artistSongs, sort: 'default', filters: EMPTY_SONG_FILTERS, defaultSortLabel: 'Relevance', onSort: () => undefined, onFilters: () => undefined, showEmptyFilters: true }));
    expect(markup).toContain('aria-label="Filter by source"');
    expect(markup).toContain('Ultimate Guitar');
    expect(markup).toContain('aria-label="Filter by type"');
    expect(markup).not.toContain('aria-label="Filter by artist"');
  });
});
