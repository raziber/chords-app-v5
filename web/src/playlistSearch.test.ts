import { describe, expect, it } from 'vitest';
import { filterPlaylistSongs } from './playlistSearch';
import type { Song } from './types';

const songs: Song[] = [
  { id: '1', title: 'Here Comes the Sun', artist: 'The Beatles' },
  { id: '2', title: 'Purple Rain', artist: 'Prince' },
];

describe('playlist search', () => {
  it('matches title and artist case-insensitively while preserving order', () => {
    expect(filterPlaylistSongs(songs, '  comes  ').map(song => song.id)).toEqual(['1']);
    expect(filterPlaylistSongs(songs, 'PRINCE').map(song => song.id)).toEqual(['2']);
    expect(filterPlaylistSongs(songs, '')).toBe(songs);
  });
});
