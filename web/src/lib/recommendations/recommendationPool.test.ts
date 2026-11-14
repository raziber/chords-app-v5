import { describe, expect, it, vi } from 'vitest';
import { api } from '../api';
import { loadRecommendationPool } from './recommendationPool';

vi.mock('../api', () => ({ api: { catalogPlaylists: vi.fn(), catalogPlaylist: vi.fn() } }));
const song = (id: string, artist: string) => ({ id, artist, title: id });

describe('curated recommendation pool', () => {
  it('prioritizes seed artists, limits requests, and retains previews when a page fails', async () => {
    const playlists = ['a', 'b', 'c', 'match'].map(id => ({ id, name: id, preview_songs: [song(id, id === 'match' ? 'Seed Artist' : 'Other')] }));
    vi.mocked(api.catalogPlaylists).mockResolvedValue({ playlists });
    vi.mocked(api.catalogPlaylist).mockImplementation(async id => {
      if (id === 'a') throw new Error('Unavailable');
      return { playlist: { id, name: id }, songs: [song(`page-${id}`, 'Discovered')] };
    });
    const controller = new AbortController();
    const pool = await loadRecommendationPool([song('seed', 'Seed Artist')], controller.signal);
    expect(vi.mocked(api.catalogPlaylist).mock.calls.map(call => call[0])).toEqual(['match', 'a', 'b']);
    expect(pool.songs.map(item => item.id)).toContain('page-match');
    expect(pool.songs.map(item => item.id)).toContain('a');
    expect(pool.items).toContainEqual({ playlist_id: 'catalog:match', song_id: 'page-match' });
    expect(pool.partial).toBe(true);
  });

  it('discards results when the request is cancelled', async () => {
    vi.mocked(api.catalogPlaylists).mockResolvedValue({ playlists: [] });
    const controller = new AbortController(); controller.abort();
    await expect(loadRecommendationPool([], controller.signal)).rejects.toMatchObject({ name: 'AbortError' });
  });
});
