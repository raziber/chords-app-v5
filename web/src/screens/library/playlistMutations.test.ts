import { describe, expect, it, vi } from 'vitest';
import { duplicatePlaylist, duplicatePlaylistName, transferPlaylistSongs } from './playlistMutations';
import type { Song } from '../../lib/types';

const songs: Song[] = [{ id: '1', title: 'One', artist: 'Artist' }, { id: '2', title: 'Two', artist: 'Artist' }];

describe('playlist mutations', () => {
  it('creates an independent copy and adds every song to it', async () => {
    const client = { createPlaylist: vi.fn().mockResolvedValue({ id: 'copy', name: 'Set copy', kind: 'user' }), deletePlaylist: vi.fn(), addSong: vi.fn().mockResolvedValue(undefined) };
    await expect(duplicatePlaylist(client, 'Set', songs)).resolves.toMatchObject({ id: 'copy' });
    expect(client.createPlaylist).toHaveBeenCalledWith('Set copy');
    expect(client.addSong.mock.calls).toEqual([['copy', '1', songs[0]], ['copy', '2', songs[1]]]);
    expect(duplicatePlaylistName('x'.repeat(90))).toHaveLength(80);
  });

  it('serializes duplicate writes and spaces requests under the API rate limit', async () => {
    let active = 0;
    let maximumActive = 0;
    const startedAt: number[] = [];
    const client = {
      createPlaylist: vi.fn().mockResolvedValue({ id: 'copy', name: 'Set copy', kind: 'user' }),
      deletePlaylist: vi.fn(),
      addSong: vi.fn(async () => {
        active += 1;
        maximumActive = Math.max(maximumActive, active);
        startedAt.push(Date.now());
        await new Promise(resolve => setTimeout(resolve, 1));
        active -= 1;
      }),
    };
    await duplicatePlaylist(client, 'Set', songs);
    expect(maximumActive).toBe(1);
    expect(startedAt[1] - startedAt[0]).toBeGreaterThanOrEqual(120);
  });

  it('removes an incomplete duplicate if copying a song fails', async () => {
    const client = { createPlaylist: vi.fn().mockResolvedValue({ id: 'copy', name: 'Set copy', kind: 'user' }), deletePlaylist: vi.fn().mockResolvedValue(undefined), addSong: vi.fn().mockRejectedValue(new Error('failed')) };
    await expect(duplicatePlaylist(client, 'Set', songs)).rejects.toThrow('failed');
    expect(client.deletePlaylist).toHaveBeenCalledWith('copy');
  });

  it('copies every song before removing source songs during a move', async () => {
    const events: string[] = [];
    const client = { addSong: vi.fn(async (_target: string, id: string) => { events.push(`add:${id}`); }) };
    const removeSource = vi.fn(async (song: Song) => { events.push(`remove:${song.id}`); });
    await transferPlaylistSongs({ client, targetId: 'target', songs, removeSource });
    expect(events.slice(0, 2)).toEqual(['add:1', 'add:2']);
    expect(events.slice(2)).toEqual(['remove:1', 'remove:2']);
  });

  it('does not remove source songs when copying to the target fails', async () => {
    const client = { addSong: vi.fn().mockRejectedValue(new Error('failed')) };
    const removeSource = vi.fn();
    await expect(transferPlaylistSongs({ client, targetId: 'target', songs, removeSource })).rejects.toThrow('failed');
    expect(removeSource).not.toHaveBeenCalled();
  });
});
