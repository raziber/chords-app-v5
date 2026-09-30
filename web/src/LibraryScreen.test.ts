import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('./api', () => ({ api: {} }));

import { LibraryScreen } from './LibraryScreen';

describe('playlist management controls', () => {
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
});
