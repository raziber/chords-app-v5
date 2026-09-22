/** Coordinates multi-song playlist mutations while keeping destructive move steps last. */
import type { Playlist, Song } from './types';

export type PlaylistMutationClient = {
  createPlaylist: (name: string) => Promise<Playlist>;
  deletePlaylist: (playlistId: string) => Promise<unknown>;
  addSong: (playlistId: string, songId: string, song?: Song) => Promise<unknown>;
};

export function duplicatePlaylistName(name: string): string {
  const trimmed = name.trim() || 'Untitled';
  return `${trimmed.slice(0, 75)} copy`;
}

export async function duplicatePlaylist(client: PlaylistMutationClient, name: string, songs: Song[]): Promise<Playlist> {
  const copy = await client.createPlaylist(duplicatePlaylistName(name));
  try {
    await Promise.all(songs.map(song => client.addSong(copy.id, song.id, song)));
  } catch (cause) {
    await client.deletePlaylist(copy.id);
    throw cause;
  }
  return copy;
}

export async function transferPlaylistSongs({ client, targetId, songs, removeSource }: { client: Pick<PlaylistMutationClient, 'addSong'>; targetId: string; songs: Song[]; removeSource?: (song: Song) => Promise<unknown> }): Promise<void> {
  await Promise.all(songs.map(song => client.addSong(targetId, song.id, song)));
  if (removeSource) {
    for (const song of songs) await removeSource(song);
  }
}
