import { describe, expect, it } from 'vitest';
import { likedSongIds, likedSourcesForSong } from './likedSongs';
import type { Playlist } from '../types';

const playlists: Playlist[] = [
  { id: 'old-liked', name: 'Liked Songs', kind: 'liked' },
  { id: 'liked', name: 'Liked Songs', kind: 'liked' },
  { id: 'beach', name: 'Beach', kind: 'user' },
];
const items = [
  { playlist_id: 'old-liked', song_id: 'old-only' },
  { playlist_id: 'liked', song_id: 'new-only' },
  { playlist_id: 'old-liked', song_id: 'both' },
  { playlist_id: 'liked', song_id: 'both' },
  { playlist_id: 'beach', song_id: 'other' },
];

describe('legacy liked playlists', () => {
  it('shows the union of liked songs without counting duplicates', () => {
    expect([...likedSongIds(playlists, items)].sort()).toEqual(['both', 'new-only', 'old-only']);
  });

  it('finds every backing playlist when unliking a song', () => {
    expect(likedSourcesForSong(playlists, items, 'both')).toEqual(['old-liked', 'liked']);
    expect(likedSourcesForSong(playlists, items, 'old-only')).toEqual(['old-liked']);
    expect(likedSourcesForSong(playlists, items, 'other')).toEqual([]);
  });
});
