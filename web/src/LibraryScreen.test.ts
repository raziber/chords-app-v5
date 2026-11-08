import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({ api: {} }));
vi.mock('./SongActionsMenu', async importOriginal => {
  const actual = await importOriginal<typeof import('./SongActionsMenu')>();
  return { ...actual, ActionMenu: ({ label, children }: { label: string; children: (close: () => void) => import('react').ReactNode }) => createElement('div', { className: 'playlist-detail-menu', 'aria-label': label }, children(() => undefined)) };
});

import { LibraryScreen, playlistManagementAccess } from './LibraryScreen';

describe('playlist management controls', () => {
  it('limits shared playlist controls to the permissions returned by the API', () => {
    const shared = { id: 'set', name: 'Set list', kind: 'user' as const, can_edit: true, is_owner: false };
    expect(playlistManagementAccess(shared, true)).toEqual({ canEdit: true, isOwner: false });
    expect(playlistManagementAccess({ ...shared, can_edit: false }, true)).toEqual({ canEdit: false, isOwner: false });
    expect(playlistManagementAccess({ ...shared, is_owner: true }, true)).toEqual({ canEdit: true, isOwner: true });
  });

  it('treats playlists loaded in the owner library as editable by their owner', () => {
    expect(playlistManagementAccess({ id: 'set', name: 'Set list', kind: 'user' }, false)).toEqual({ canEdit: true, isOwner: true });
  });

  it('offers duplication and bulk selection for a populated owned playlist', () => {
    const markup = renderToStaticMarkup(createElement(LibraryScreen, {
      data: {
        playlists: [{ id: 'set', name: 'Set list', description: 'A focused rehearsal set.', kind: 'user' as const }],
        items: [{ playlist_id: 'set', song_id: 'one' }, { playlist_id: 'set', song_id: 'two' }],
        songs: [{ id: 'one', title: 'One', artist: 'Artist' }, { id: 'two', title: 'Two', artist: 'Artist' }],
      },
      refresh: () => undefined,
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      selectedPlaylistId: 'set',
      openPlaylist: () => undefined,
      closePlaylist: () => undefined,
    }));

    expect(markup).toMatch(/class="playlist-detail-top"[^>]*>.*aria-label="Playlist actions"/);
    expect(markup).toContain('aria-label="Playlist actions"');
    expect(markup).toMatch(/class="playlist-detail-menu"[^>]*[\s\S]*>Duplicate<\/button>/);
    expect(markup).toContain('>Duplicate</button>');
    expect(markup).toContain('>Select songs</button>');
    expect(markup).toContain('A focused rehearsal set.');
    expect(markup).toContain('>Edit playlist</button>');
    expect(markup).toContain('>Sharing</button>');
    expect(markup).toContain('>Delete</button>');
    expect(markup).toContain('Change cover');
  });

  it('uses the shared actions menu for owned playlist cards', () => {
    const markup = renderToStaticMarkup(createElement(LibraryScreen, {
      data: { playlists: [{ id: 'set', name: 'Set list', kind: 'user' as const }], items: [], songs: [] },
      refresh: () => undefined, openSong: () => undefined, openArtist: () => undefined,
      addToQueue: () => undefined, openPlaylist: () => undefined, closePlaylist: () => undefined,
    }));
    expect(markup).toContain('aria-label="Actions for Set list"');
    expect(markup).toContain('d="m9 5 7 7-7 7"');
    expect(markup).not.toContain('>?</em>');
    expect(markup).toContain('>Edit playlist</button>');
    expect(markup).toContain('>Delete playlist</button>');
  });

  it('shows saved shared playlists as library references without owned playlist controls', () => {
    const markup = renderToStaticMarkup(createElement(LibraryScreen, {
      data: {
        playlists: [{ id: 'source-set', name: 'Shared set', description: 'Kept in sync', kind: 'saved' as const, owner_id: 'owner', share_id: 'share-id', can_edit: false }],
        items: [{ playlist_id: 'source-set', song_id: 'song-one' }],
        songs: [{ id: 'song-one', title: 'Song one', artist: 'Artist' }],
      },
      refresh: () => undefined,
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      openPlaylist: () => undefined,
      openSharedPlaylist: () => undefined,
      closePlaylist: () => undefined,
    }));

    expect(markup).toContain('Shared set');
    expect(markup).toContain('Saved shared playlist');
    expect(markup).not.toContain('>Edit playlist</button>');
    expect(markup).not.toContain('>Delete playlist</button>');
  });

  it('lists saved artists in the library overview', () => {
    const markup = renderToStaticMarkup(createElement(LibraryScreen, {
      data: { playlists: [], items: [], songs: [], artists: [{ key: 'artist-key', name: 'Artist Name' }] },
      refresh: () => undefined,
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      openPlaylist: () => undefined,
      closePlaylist: () => undefined,
    }));
    expect(markup).toContain('Saved artists');
    expect(markup).toContain('Artist Name');
    expect(markup).toContain('Remove Artist Name from saved artists');
  });
});
