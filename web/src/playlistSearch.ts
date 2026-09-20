import type { Song } from './types';

/** Filters playlist songs by normalized title or artist text without changing their saved order. */
export function filterPlaylistSongs(songs: Song[], query: string): Song[] {
  const term = query.trim().replace(/\s+/g, ' ').toLocaleLowerCase();
  if (!term) return songs;
  return songs.filter(song => `${song.title} ${song.artist}`.toLocaleLowerCase().includes(term));
}
