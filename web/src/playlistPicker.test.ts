import { describe, expect, it, vi } from 'vitest';
import { closedPlaylistPicker, createPlaylistWithSong, reducePlaylistPicker } from './playlistPickerLogic';
import type { Song } from './types';

describe('playlist picker state', () => {
  it('closes from both the playlist list and the create form', () => {
    const open = reducePlaylistPicker(closedPlaylistPicker, 'toggle');
    expect(open).toEqual({ open: true, creating: false });
    expect(reducePlaylistPicker(open, 'dismiss')).toEqual(closedPlaylistPicker);

    const creating = reducePlaylistPicker(open, 'start-create');
    expect(creating).toEqual({ open: true, creating: true });
    expect(reducePlaylistPicker(creating, 'dismiss')).toEqual(closedPlaylistPicker);
  });

  it('returns from playlist creation without closing the picker', () => {
    const creating = { open: true, creating: true };
    expect(reducePlaylistPicker(creating, 'cancel-create')).toEqual({ open: true, creating: false });
  });
});

describe('createPlaylistWithSong', () => {
  it('adds the current song to the newly created playlist', async () => {
    const song: Song = { id: 'song-1', title: 'Example', artist: 'Artist' };
    const createPlaylist = vi.fn().mockResolvedValue({ id: 'new-playlist', name: 'Practice', kind: 'user' });
    const addSong = vi.fn().mockResolvedValue(undefined);

    await expect(createPlaylistWithSong({ createPlaylist, addSong }, '  Practice  ', song)).resolves.toMatchObject({ id: 'new-playlist' });

    expect(createPlaylist).toHaveBeenCalledWith('Practice');
    expect(addSong).toHaveBeenCalledWith('new-playlist', 'song-1', song);
    expect(createPlaylist.mock.invocationCallOrder[0]).toBeLessThan(addSong.mock.invocationCallOrder[0]);
  });
});
