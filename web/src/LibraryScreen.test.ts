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
