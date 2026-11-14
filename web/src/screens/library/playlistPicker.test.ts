import { describe, expect, it, vi } from 'vitest';
import { closedPlaylistPicker, createPlaylistWithSong, matchingPlaylists, reducePlaylistPicker } from './playlistPickerLogic';
import type { Song } from '../../lib/types';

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

describe('playlist search', () => {
  it('matches names case-insensitively and preserves their order', () => {
    const lists = [{ id: '1', name: 'Practice', kind: 'user' as const }, { id: '2', name: 'Gig', kind: 'user' as const }, { id: '3', name: 'Practice band', kind: 'user' as const }];
    expect(matchingPlaylists(lists, ' PRACTICE ').map(list => list.id)).toEqual(['1', '3']);
    expect(matchingPlaylists(lists, 'missing')).toEqual([]);
    expect(matchingPlaylists(lists, ' ')).toBe(lists);
  });
});
