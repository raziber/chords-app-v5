import { useMemo, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from './api';
import { likedSongIds, likedSourcesForSong } from './likedSongs';
import { PlaylistCover } from './PlaylistCover';
import { filterPlaylistSongs } from './playlistSearch';
import { groupSongResults } from './SearchScreen';
import { SongActionsMenu } from './SongActionsMenu';
import { SongCard } from './SongCard';
import { useSongListView } from './songListView';
import type { Playlist, Song } from './types';
import './search-library.css';

type LibraryData = { playlists: Playlist[]; items: { playlist_id: string; song_id: string }[]; songs: Song[] };
type LibraryScreenProps = { data: LibraryData; refresh: () => void | Promise<void>; openSong: (song: Song, fallback?: Song[], source?: string) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; selectedPlaylistId?: string; openPlaylist: (playlistId: string) => void; closePlaylist: () => void };
const likedPlaylist: Playlist = { id: 'liked', name: 'Liked Songs', kind: 'liked' };

export function LibraryScreen({ data, refresh, openSong, openArtist, addToQueue, selectedPlaylistId, openPlaylist, closePlaylist }: LibraryScreenProps) {
  const [dialog, setDialog] = useState<{ mode: 'create' } | { mode: 'rename'; playlist: Playlist }>();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState<string>();
  const [undo, setUndo] = useState<{ playlistId: string; songId: string; songTitle: string }>();
  const [menuPlaylistId, setMenuPlaylistId] = useState<string>();

  const playlists = [data.playlists.find(playlist => playlist.id === likedPlaylist.id) ?? likedPlaylist,
    ...data.playlists.filter(playlist => playlist.id !== likedPlaylist.id && playlist.kind !== 'liked')];
  const selected = playlists.find((playlist) => playlist.id === selectedPlaylistId);
  const songsFor = (playlistId: string) => {
    const ids = playlistId === 'liked' ? likedSongIds(data.playlists, data.items)
      : new Set(data.items.filter((item) => item.playlist_id === playlistId).map((item) => item.song_id));
    return data.songs.filter((song) => ids.has(song.id));
  };
  const selectedSongs = useMemo(() => selected ? songsFor(selected.id) : [], [data, selected]);

  const run = async (action: () => Promise<void>) => {
    setPending(true);
    setError(undefined);
    try {
      await action();
      await refresh();
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'That change could not be saved.');
    } finally {
      setPending(false);
    }
  };

  const removeSong = (playlistId: string, song: Song) => void run(async () => {
    if (playlistId === 'liked') {
      for (const sourceId of likedSourcesForSong(data.playlists, data.items, song.id)) await api.removeSong(sourceId, song.id);
    } else await api.removeSong(playlistId, song.id);
    setUndo({ playlistId, songId: song.id, songTitle: song.title });
  });

  const restoreSong = () => {
    if (!undo) return;
    const item = undo;
    void run(async () => {
      await api.addSong(item.playlistId, item.songId);
      setUndo(undefined);
    });
  };

  const deletePlaylist = (playlist: Playlist) => {
    if (!window.confirm(`Delete “${playlist.name}”? Songs themselves will stay in your library.`)) return;
    setMenuPlaylistId(undefined);
    void run(async () => {
      await api.deletePlaylist(playlist.id);
      if (selectedPlaylistId === playlist.id) closePlaylist();
    });
  };

  const content = selected ? (
    <PlaylistDetail key={selected.id} playlist={selected} songs={selectedSongs} close={closePlaylist} openSong={openSong} openArtist={openArtist} addToQueue={addToQueue} removeSong={removeSong} deletePlaylist={deletePlaylist} pending={pending} error={error} playlists={data.playlists} refreshLibrary={refresh} onError={setError} />
  ) : <div className="library-screen">
    <div className="page-title"><div><p>YOUR MUSIC</p><h1>Library</h1></div><button type="button" className="pill" onClick={() => setDialog({ mode: 'create' })}>+ Playlist</button></div>
    {error && <div className="screen-error" role="alert">{error}</div>}
    <div className="playlist-grid">
      {playlists.map((playlist) => { const songs = songsFor(playlist.id); return <PlaylistCard key={playlist.id} playlist={playlist} songs={songs} open={() => openPlaylist(playlist.id)} menuOpen={menuPlaylistId === playlist.id} toggleMenu={() => setMenuPlaylistId(menuPlaylistId === playlist.id ? undefined : playlist.id)} rename={() => { setMenuPlaylistId(undefined); setDialog({ mode: 'rename', playlist }); }} deletePlaylist={() => deletePlaylist(playlist)} pending={pending} />; })}
    </div>
  </div>;

  return <>
    {content}
    {undo && <div className="undo-bar" role="status"><span>Removed “{undo.songTitle}”</span><button type="button" disabled={pending} onClick={restoreSong}>Undo</button></div>}
    {dialog && <PlaylistDialog dialog={dialog} close={() => setDialog(undefined)} submit={(name) => void run(async () => {
      if (dialog.mode === 'create') await api.createPlaylist(name);
      else await api.renamePlaylist(dialog.playlist.id, name);
      setDialog(undefined);
    })} pending={pending} />}
  </>;
}

function PlaylistCard({ playlist, songs, open, menuOpen, toggleMenu, rename, deletePlaylist, pending }: { playlist: Playlist; songs: Song[]; open: () => void; menuOpen: boolean; toggleMenu: () => void; rename: () => void; deletePlaylist: () => void; pending: boolean }) {
  return <article className="playlist-card"><button type="button" className="playlist-open" onClick={open}><PlaylistCover playlist={playlist} songs={songs} /><span><strong>{playlist.name}</strong><small>{songs.length} {songs.length === 1 ? 'song' : 'songs'}</small></span><em aria-hidden="true">›</em></button>{playlist.kind === 'user' && <div className="playlist-actions"><button type="button" className="playlist-menu" aria-label={`Actions for ${playlist.name}`} aria-haspopup="menu" aria-expanded={menuOpen} onClick={toggleMenu}>•••</button>{menuOpen && <div className="playlist-action-menu" role="menu"><button type="button" role="menuitem" onClick={rename}>Rename</button><button type="button" role="menuitem" className="danger" disabled={pending} onClick={deletePlaylist}>Delete playlist</button></div>}</div>}</article>;
}

function PlaylistDetail({ playlist, songs, close, openSong, openArtist, addToQueue, removeSong, deletePlaylist, pending, error, playlists, refreshLibrary, onError }: { playlist: Playlist; songs: Song[]; close: () => void; openSong: (song: Song, fallback?: Song[], source?: string) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; removeSong: (playlistId: string, song: Song) => void; deletePlaylist: (playlist: Playlist) => void; pending: boolean; error?: string; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void }) {
  const [query, setQuery] = useState('');
  const filteredSongs = filterPlaylistSongs(songs, query);
  const filteredGroups = groupSongResults(filteredSongs);
  const songList = useSongListView(filteredGroups.map(group => group.primary), playlist.id, 'Playlist order');
  const groups = songList.songs.map(song => filteredGroups.find(group => group.primary === song)!);
  const queue = groupSongResults(songs).map(group => group.primary);
  const narrowed = Boolean(query.trim() || songList.isFiltered);
  const countLabel = narrowed ? `${groups.length} of ${queue.length} songs` : `${queue.length} ${queue.length === 1 ? 'song' : 'songs'}`;
  return <div className="playlist-detail"><button type="button" className="back-button" onClick={close}>‹ <span>Library</span></button><p>PLAYLIST</p><div className="playlist-detail-title"><h1>{playlist.name}</h1>{playlist.kind === 'user' && <button type="button" className="delete-playlist" disabled={pending} onClick={() => deletePlaylist(playlist)}>Delete</button>}</div>{songs.length > 0 && <label className="search playlist-search" htmlFor="playlist-song-search"><span aria-hidden="true">⌕</span><input id="playlist-song-search" value={query} onChange={event => setQuery(event.target.value)} placeholder="Search in playlist" />{query && <button type="button" aria-label="Clear playlist search" onClick={() => setQuery('')}>×</button>}</label>}{songList.controls}<div className="section-head"><h2>{countLabel}</h2></div>{error && <div className="screen-error" role="alert">{error}</div>}<div className="song-list">{groups.map(({ primary, variants }) => <PlaylistSong key={primary.id} playlist={playlist} song={primary} queue={queue} otherVersions={variants.slice(1)} openSong={openSong} openArtist={openArtist} addToQueue={addToQueue} removeSong={removeSong} pending={pending} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} />)}</div>{!songs.length && <div className="empty">This playlist is ready for songs.</div>}{songs.length > 0 && groups.length === 0 && <div className="empty playlist-filter-empty">{query.trim() && !songList.isFiltered ? `No songs match “${query.trim()}”.` : 'No songs match the current filters.'}</div>}</div>;
}

function PlaylistSong({ playlist, song, queue, otherVersions, openSong, openArtist, addToQueue, removeSong, pending, playlists, refreshLibrary, onError }: { playlist: Playlist; song: Song; queue: Song[]; otherVersions: Song[]; openSong: (song: Song, fallback?: Song[], source?: string) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; removeSong: (playlistId: string, song: Song) => void; pending: boolean; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void }) {
  return <div className="library-song"><SongCard song={song} openSong={() => openSong(song, queue, playlist.name)} openArtist={openArtist}/><SongActionsMenu song={song} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue} otherVersions={otherVersions} openVersion={openSong} className="playlist-song-menu">{close => <button type="button" className="danger" disabled={pending} onClick={() => { close(); removeSong(playlist.id, song); }}>Remove from playlist</button>}</SongActionsMenu></div>;
}

function PlaylistDialog({ dialog, close, submit, pending }: { dialog: { mode: 'create' } | { mode: 'rename'; playlist: Playlist }; close: () => void; submit: (name: string) => void; pending: boolean }) {
  const [name, setName] = useState(dialog.mode === 'rename' ? dialog.playlist.name : '');
  const onSubmit = (event: FormEvent) => { event.preventDefault(); if (name.trim()) submit(name.trim()); };
  return <div className="dialog-backdrop" role="presentation" onMouseDown={close}><form className="playlist-dialog" role="dialog" aria-modal="true" aria-labelledby="playlist-dialog-title" onMouseDown={(event) => event.stopPropagation()} onSubmit={onSubmit}><h2 id="playlist-dialog-title">{dialog.mode === 'create' ? 'New playlist' : 'Rename playlist'}</h2><label htmlFor="playlist-name">Name</label><input id="playlist-name" autoFocus value={name} maxLength={80} onChange={(event) => setName(event.target.value)} /><div><button type="button" onClick={close}>Cancel</button><button className="pill" disabled={pending || !name.trim()}>{pending ? 'Saving…' : 'Save'}</button></div></form></div>;
}
