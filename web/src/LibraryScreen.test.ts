import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({ api: {} }));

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

    expect(markup).toContain('>Duplicate</button>');
    expect(markup).toContain('>Select songs</button>');
    expect(markup).toContain('A focused rehearsal set.');
    expect(markup).toContain('>Edit playlist</button>');
    expect(markup).toContain('>Sharing</button>');
    expect(markup).toContain('>Delete</button>');
    expect(markup).toContain('Change cover');
  });
});
