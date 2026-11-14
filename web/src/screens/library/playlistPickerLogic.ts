import type { Playlist, Song } from '../../lib/types';

/** Keeps the add-to-playlist popover's open and create-form states deterministic. */
export type PlaylistPickerState = { open: boolean; creating: boolean };
export type PlaylistPickerAction = 'toggle' | 'dismiss' | 'start-create' | 'cancel-create';

export const closedPlaylistPicker: PlaylistPickerState = { open: false, creating: false };

export function reducePlaylistPicker(state: PlaylistPickerState, action: PlaylistPickerAction): PlaylistPickerState {
  if (action === 'dismiss') return closedPlaylistPicker;
  if (action === 'toggle') return state.open ? closedPlaylistPicker : { open: true, creating: false };
  if (action === 'start-create') return { open: true, creating: true };
  return { open: true, creating: false };
}

/** Creates a playlist and adds the current song before reporting success to the picker. */
export async function createPlaylistWithSong(
  client: Pick<typeof import('../../lib/api').api, 'createPlaylist' | 'addSong'>,
  name: string,
  song: Song,
): Promise<Playlist> {
  const playlist = await client.createPlaylist(name.trim());
  await client.addSong(playlist.id, song.id, song);
  return playlist;
}

/** Matches playlist names without changing their original order. */
export function matchingPlaylists(playlists: Playlist[], query: string): Playlist[] {
  const term = query.trim().toLocaleLowerCase();
  return term ? playlists.filter(playlist => playlist.name.toLocaleLowerCase().includes(term)) : playlists;
}
