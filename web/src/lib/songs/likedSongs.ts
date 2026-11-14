import type { Playlist } from '../types';

type Item = { playlist_id: string; song_id: string };

export function likedPlaylistIds(playlists: Playlist[]): string[] {
  return playlists.filter(playlist => playlist.kind === 'liked' || playlist.id === 'liked').map(playlist => playlist.id);
}

export function likedSongIds(playlists: Playlist[], items: Item[]): Set<string> {
  const ids = new Set(likedPlaylistIds(playlists));
  return new Set(items.filter(item => ids.has(item.playlist_id)).map(item => item.song_id));
}

export function likedSourcesForSong(playlists: Playlist[], items: Item[], songId: string): string[] {
  const ids = new Set(likedPlaylistIds(playlists));
  return [...new Set(items.filter(item => item.song_id === songId && ids.has(item.playlist_id)).map(item => item.playlist_id))];
}
