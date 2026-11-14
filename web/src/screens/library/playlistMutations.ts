/** Coordinates multi-song playlist mutations while keeping destructive move steps last. */
import type { Playlist, Song } from '../../lib/types';

export type PlaylistMutationClient = {
  createPlaylist: (name: string) => Promise<Playlist>;
  deletePlaylist: (playlistId: string) => Promise<unknown>;
  addSong: (playlistId: string, songId: string, song?: Song) => Promise<unknown>;
};

export function duplicatePlaylistName(name: string): string {
  const trimmed = name.trim() || 'Untitled';
  return `${trimmed.slice(0, 75)} copy`;
}

const MIN_ADD_INTERVAL_MS = 125;

/** Serializes revision-conditional playlist writes and stays under API throttling. */
async function addPlaylistSongs(client: Pick<PlaylistMutationClient, 'addSong'>, playlistId: string, songs: Song[]): Promise<void> {
  let lastStartedAt = 0;
  for (const song of songs) {
    const waitMs = MIN_ADD_INTERVAL_MS - (Date.now() - lastStartedAt);
    if (waitMs > 0) await new Promise(resolve => setTimeout(resolve, waitMs));
    lastStartedAt = Date.now();
    await client.addSong(playlistId, song.id, song);
  }
}

export async function duplicatePlaylist(client: PlaylistMutationClient, name: string, songs: Song[]): Promise<Playlist> {
  const copy = await client.createPlaylist(duplicatePlaylistName(name));
  try {
    await addPlaylistSongs(client, copy.id, songs);
  } catch (cause) {
    await client.deletePlaylist(copy.id);
    throw cause;
  }
  return copy;
}

export async function transferPlaylistSongs({ client, targetId, songs, removeSource }: { client: Pick<PlaylistMutationClient, 'addSong'>; targetId: string; songs: Song[]; removeSource?: (song: Song) => Promise<unknown> }): Promise<void> {
  await addPlaylistSongs(client, targetId, songs);
  if (removeSource) {
    for (const song of songs) await removeSource(song);
  }
}
