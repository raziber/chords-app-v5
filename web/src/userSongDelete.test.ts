import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { api } from './api';
import type { PlaylistItem, Song } from './types';

function createMemoryStorage(): Storage {
  const store = new Map<string, string>();
  return {
    get length() { return store.size; },
    clear() { store.clear(); },
    getItem(key: string) { return store.get(key) ?? null; },
    key(index: number) { return [...store.keys()][index] ?? null; },
    removeItem(key: string) { store.delete(key); },
    setItem(key: string, value: string) { store.set(key, value); },
  };
}

describe('demo mode user song deletion', () => {
  const originalLocalStorage = globalThis.localStorage;

  beforeEach(() => {
    Object.defineProperty(globalThis, 'localStorage', {
      value: createMemoryStorage(),
      configurable: true,
      writable: true,
    });
  });

  afterEach(() => {
    if (originalLocalStorage === undefined) {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    } else {
      Object.defineProperty(globalThis, 'localStorage', {
        value: originalLocalStorage,
        configurable: true,
        writable: true,
      });
    }
  });

  it('deletes user-owned saved songs and drafts locally and cleans up playlists and personal overlays', async () => {
    const saved = await api.createSong({
      title: 'Campfire Original',
      artist: 'Me',
      sections: [{ name: 'Verse', lines: [{ type: 'lyrics', text: 'Under stars' }] }],
      status: 'published',
    });
    const draft = await api.createSong({
      title: 'Rough Idea',
      artist: '',
      sections: [],
      raw_content: 'Am\nSketch',
      status: 'draft',
    });
    const playlist = await api.createPlaylist('Favorites', 'user');
    await api.addSong('liked', saved.id, saved);
    await api.addSong(playlist.id, saved.id, saved);
    await api.savePersonalSong(saved.id, { ...saved, title: 'Personal Copy' });

    await api.deleteSong(saved.id);
    const afterSavedDelete = await api.library();
    expect(afterSavedDelete.songs.some((item: Song) => item.id === saved.id)).toBe(false);
    expect(afterSavedDelete.items.some((item: PlaylistItem) => item.song_id === saved.id)).toBe(false);
    expect(await api.personalSong(saved.id)).toBeUndefined();
    expect(afterSavedDelete.songs.some((item: Song) => item.id === draft.id)).toBe(true);

    await api.deleteSong(draft.id);
    const afterDraftDelete = await api.library();
    expect(afterDraftDelete.songs.some((item: Song) => item.id === draft.id)).toBe(false);
  });

  it('rejects deleting non-owned or unknown songs in demo mode', async () => {
    await expect(api.deleteSong('demo-midnight')).rejects.toThrow('Song not found.');
    await expect(api.deleteSong('nonexistent')).rejects.toThrow('Song not found.');
  });
});
