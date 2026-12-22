import { createElement } from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';
// @ts-expect-error Node types are intentionally not shipped with the browser app.
import { readFileSync } from 'node:fs';

vi.mock('./api', () => ({ api: {}, isDemo: false }));
vi.mock('./SongActionsMenu', async importOriginal => {
  const actual = await importOriginal<typeof import('./SongActionsMenu')>();
  return { ...actual, ActionMenu: ({ label, children }: { label: string; children: (close: () => void) => import('react').ReactNode }) => createElement('div', { className: 'playlist-detail-menu', 'aria-label': label }, children(() => undefined)) };
});

import { CatalogPlaylists } from './CatalogPlaylists';
import { LibraryScreen, playlistManagementAccess } from './LibraryScreen';
import { SearchScreen } from './SearchScreen';
import { TunerScreen } from './TunerScreen';

const emberCss: string = readFileSync(new URL('./ember.css', import.meta.url), 'utf8');
const playlistBulkCss: string = readFileSync(new URL('./playlist-bulk.css', import.meta.url), 'utf8');
const playlistDescriptionCss: string = readFileSync(new URL('./playlist-description.css', import.meta.url), 'utf8');
const tunerCss: string = readFileSync(new URL('./tuner.css', import.meta.url), 'utf8');
const createCss: string = readFileSync(new URL('./create-song/create-song.css', import.meta.url), 'utf8');
const libraryScreenSource: string = readFileSync(new URL('./LibraryScreen.tsx', import.meta.url), 'utf8');

describe('my songs create entry', () => {
  it('shows My songs with a New song button even when empty', () => {
    const markup = renderToStaticMarkup(createElement(LibraryScreen, {
      data: { playlists: [], items: [], songs: [] },
      refresh: () => undefined,
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      onCreateSong: () => undefined,
      openPlaylist: () => undefined,
      closePlaylist: () => undefined,
    }));
    expect(markup).toContain('>My songs</h2>');
    expect(markup).toContain('class="pill library-new-song"');
    expect(markup).toContain('+ New song</button>');
  });
});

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

  it('offers duplication and bulk selection in the composed header for a populated owned playlist', () => {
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

    expect(markup).toMatch(/class="playlist-detail-header"[^>]*>[\s\S]*aria-label="Playlist actions"[\s\S]*class="song-list-controls"/);
    expect(markup).toContain('aria-label="Playlist actions"');
    expect(markup).toMatch(/class="playlist-detail-menu"[^>]*[\s\S]*>Duplicate<\/button>/);
    expect(markup).toContain('>Duplicate</button>');
    expect(markup).not.toContain('Select songs');
    expect(markup).toContain('A focused rehearsal set.');
    expect(markup).toContain('>Edit playlist</button>');
    expect(markup).toContain('>Sharing</button>');
    expect(markup).toContain('>Delete</button>');
    expect(markup).toContain('Change cover');
    expect(markup).not.toContain('class="playlist-detail-top"');
    expect(markup).not.toContain('class="section-head"');

    const order = [
      markup.indexOf('class="playlist-detail-nav"'),
      markup.indexOf('class="playlist-detail-header"'),
      markup.indexOf('playlist-cover-large'),
      markup.indexOf('class="playlist-detail-info"'),
      markup.indexOf('<h1>Set list</h1>'),
      markup.indexOf('class="playlist-detail-description"'),
      markup.indexOf('class="playlist-detail-meta"'),
      markup.indexOf('class="playlist-detail-count">2 songs</span>'),
      markup.indexOf('aria-label="Playlist actions"'),
      markup.indexOf('class="song-list-controls"'),
      markup.indexOf('class="song-list"'),
    ];
    expect(order[0]).toBeGreaterThan(-1);
    for (let index = 1; index < order.length; index += 1) {
      expect(order[index]).toBeGreaterThan(order[index - 1]);
    }
  });

  it('keeps the Liked Songs detail variant coherent without user-only management actions', () => {
    const markup = renderToStaticMarkup(createElement(LibraryScreen, {
      data: {
        playlists: [{ id: 'liked', name: 'Liked Songs', kind: 'liked' as const }],
        items: [{ playlist_id: 'liked', song_id: 'one' }, { playlist_id: 'liked', song_id: 'two' }],
        songs: [{ id: 'one', title: 'One', artist: 'Artist A' }, { id: 'two', title: 'Two', artist: 'Artist B' }],
      },
      refresh: () => undefined,
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      selectedPlaylistId: 'liked',
      openPlaylist: () => undefined,
      closePlaylist: () => undefined,
    }));

    expect(markup).toContain('class="playlist-detail-header"');
    expect(markup).toContain('playlist-cover-liked');
    expect(markup).toContain('<h1>Liked Songs</h1>');
    expect(markup).toContain('class="playlist-detail-count">2 songs</span>');
    expect(markup).not.toContain('Select songs');
    expect(markup).toContain('>Duplicate</button>');
    expect(markup).not.toContain('class="playlist-detail-description"');
    expect(markup).not.toContain('>Edit playlist</button>');
    expect(markup).not.toContain('>Delete</button>');
  });

  it('uses the same composed header layout for curated catalog playlists', () => {
    const markup = renderToStaticMarkup(createElement(CatalogPlaylists, {
      selectedPlaylistId: 'beach-vibes',
      openPlaylist: () => undefined,
      closePlaylist: () => undefined,
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      playlists: [],
      refreshLibrary: () => undefined,
      onError: () => undefined,
    }));

    expect(markup).toContain('class="playlist-detail catalog-playlist-detail"');
    expect(markup).toContain('<span>Home</span>');
    expect(markup).toContain('class="playlist-detail-count">Curated playlist</span>');
    expect(markup).not.toContain('class="playlist-detail-title"');

    const order = [
      markup.indexOf('class="playlist-detail-nav"'),
      markup.indexOf('class="playlist-detail-header"'),
      markup.indexOf('playlist-cover-large'),
      markup.indexOf('class="playlist-detail-info"'),
      markup.indexOf('<h1>beach-vibes</h1>'),
      markup.indexOf('class="playlist-detail-meta"'),
    ];
    expect(order[0]).toBeGreaterThan(-1);
    for (let index = 1; index < order.length; index += 1) {
      expect(order[index]).toBeGreaterThan(order[index - 1]);
    }
  });

  it('styles the composed playlist header and full-width responsive controls row', () => {
    expect(emberCss).toMatch(
      /\.playlist-detail-header\s*\{[^}]*display:\s*flex;[^}]*align-items:\s*flex-start;[^}]*gap:\s*16px;/,
    );
    expect(emberCss).toMatch(
      /\.playlist-detail-header \.playlist-cover-large\s*\{[^}]*width:\s*80px;[^}]*height:\s*80px;[^}]*flex:\s*none;/,
    );
    expect(emberCss).toMatch(
      /\.playlist-detail-header h1\s*\{[^}]*font-size:\s*clamp\(22px,\s*3vw,\s*30px\);[^}]*unicode-bidi:\s*plaintext;/,
    );
    expect(emberCss).toMatch(
      /\.playlist-detail-meta \.playlist-action-button\s*\{[^}]*border:\s*1px solid var\(--border-strong\);[^}]*border-radius:\s*var\(--radius-control\);[^}]*background:\s*var\(--surface\);/,
    );
    expect(emberCss).toMatch(
      /\.playlist-detail-header \.playlist-detail-menu\s*\{[^}]*position:\s*relative;[^}]*align-self:\s*flex-start;/,
    );
    expect(emberCss).toMatch(
      /\.playlist-detail \.song-list-controls\s*\{[^}]*width:\s*100%;[^}]*border-top:\s*1px solid var\(--border-subtle\);/,
    );
    expect(emberCss).toMatch(
      /\.playlist-detail \.song-list-search-label\s*\{[^}]*flex:\s*1 1 180px;[^}]*max-width:\s*400px;/,
    );
    expect(emberCss).toMatch(
      /\.playlist-detail \.song-list-search-label \+ \.song-list-sort\s*\{[^}]*margin-left:\s*auto;/,
    );

    const mobileHeaderBlock = emberCss.match(/@media \(max-width: 639px\)\s*\{\s*\.playlist-detail-nav[\s\S]*?\n\}/)?.[0] ?? '';
    expect(mobileHeaderBlock).not.toBe('');
    expect(mobileHeaderBlock).toMatch(
      /\.playlist-detail \.song-list-search-label\s*\{[^}]*flex:\s*1 0 100%;[^}]*max-width:\s*none;/,
    );
    expect(mobileHeaderBlock).toMatch(
      /\.playlist-detail \.song-list-search-label \+ \.song-list-sort\s*\{[^}]*margin-left:\s*0;/,
    );
    expect(mobileHeaderBlock).toMatch(
      /\.playlist-detail \.song-list-filter-trigger\s*\{[^}]*margin-left:\s*auto;/,
    );

    expect(playlistBulkCss).toContain('.playlist-detail-header .playlist-detail-menu{');
    expect(playlistBulkCss).not.toContain('.playlist-detail-top');
    expect(playlistDescriptionCss).toMatch(/\.playlist-detail-description\{[^}]*margin:0;/);
    expect(playlistDescriptionCss).not.toContain('!important');
  });

  it('uses the shared actions menu for owned playlist cards', () => {
    const markup = renderToStaticMarkup(createElement(LibraryScreen, {
      data: { playlists: [{ id: 'set', name: 'Set list', kind: 'user' as const }], items: [], songs: [] },
      refresh: () => undefined, openSong: () => undefined, openArtist: () => undefined,
      addToQueue: () => undefined, openPlaylist: () => undefined, closePlaylist: () => undefined,
    }));
    expect(markup).toContain('aria-label="Actions for Set list"');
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

  it('limits desktop playlist cards to 2 columns and keeps 1 column on mobile', () => {
    expect(emberCss).toMatch(/\.library-screen \.playlist-grid\s*\{\s*grid-template-columns:\s*minmax\(0,\s*1fr\);/);
    expect(emberCss).toMatch(
      /@media \(min-width: 768px\)\s*\{[\s\S]*\.library-screen \.playlist-grid\s*\{[^}]*grid-template-columns:\s*repeat\(2,\s*minmax\(0,\s*1fr\)\);/,
    );
    expect(emberCss).not.toMatch(/\.library-screen \.playlist-grid\s*\{[^}]*auto-fill/);
  });

  it('keeps Home, Library, Tuner, Create, and Settings titles aligned on the same page shell rhythm', () => {
    const homeMarkup = renderToStaticMarkup(createElement(SearchScreen, {
      query: '',
      onQueryChange: () => undefined,
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      playlists: [],
      refreshLibrary: () => undefined,
      onError: () => undefined,
      openPlaylist: () => undefined,
      closePlaylist: () => undefined,
    }));
    const libraryMarkup = renderToStaticMarkup(createElement(LibraryScreen, {
      data: { playlists: [], items: [], songs: [] },
      refresh: () => undefined,
      openSong: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      openPlaylist: () => undefined,
      closePlaylist: () => undefined,
    }));
    const tunerMarkup = renderToStaticMarkup(createElement(TunerScreen));

    expect(homeMarkup).toContain('<div class="page-title home-heading"><h1>Find a song and play.</h1></div>');
    expect(homeMarkup).not.toContain('<p>Chords</p>');
    expect(libraryMarkup).toContain('<div class="page-title"><h1>Library</h1>');
    expect(tunerMarkup).toContain('<div class="page-title"><h1>Tuner</h1></div>');

    expect(emberCss).toMatch(/\.home-stage > \.song-page-body\s*\{\s*padding:\s*0 0 32px;\s*\}/);
    expect(emberCss).toMatch(/\.library-screen \.page-title,\s*\.home-stage \.page-title,\s*\.tuner-page \.page-title,\s*\.settings \.page-title\s*\{[^}]*min-height:\s*36px;[^}]*margin:\s*0 0 20px;/);
    expect(emberCss).toMatch(/\.tuner-page,\s*\.create-song-page,\s*\.settings\s*\{[^}]*max-width:\s*var\(--content-max-width\);/);
    expect(tunerCss).not.toContain('margin-inline:-20px');
    expect(createCss).toContain('max-width: var(--content-max-width, 1160px);');
    expect(createCss).toMatch(/\.create-song-heading h1\s*\{[^}]*font-family:\s*var\(--font-ui\);[^}]*font-size:\s*26px;/);
  });

  it('offers delete actions with confirmation for both draft and saved songs in My songs', () => {
    const markup = renderToStaticMarkup(createElement(LibraryScreen, {
      data: {
        playlists: [{ id: 'liked', name: 'Liked Songs', kind: 'liked' }],
        items: [],
        songs: [
          { id: 'user-draft-1', title: 'Rough Sketch', artist: 'Me', user_owned: true, status: 'draft' },
          { id: 'user-saved-1', title: 'Finished Track', artist: 'Me', user_owned: true, status: 'published' },
        ],
      },
      refresh: () => undefined,
      openSong: () => undefined,
      openDraft: () => undefined,
      openDraftInReader: () => undefined,
      openArtist: () => undefined,
      addToQueue: () => undefined,
      openPlaylist: () => undefined,
      closePlaylist: () => undefined,
    }));

    expect(markup).toContain('class="library-draft-delete"');
    expect(markup).toContain('aria-label="Delete Rough Sketch"');
    expect(markup).toContain('aria-label="Actions for Finished Track"');
    expect(libraryScreenSource).toContain('Delete song');
    expect(libraryScreenSource).toContain('deleteUserSong(song)');
    expect(libraryScreenSource).toContain('api.deleteSong(song.id)');
    expect(libraryScreenSource).toContain('window.confirm(prompt)');
  });
});
