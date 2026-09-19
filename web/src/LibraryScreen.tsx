import { useEffect, useMemo, useRef, useState } from 'react';
import type { FormEvent } from 'react';
import { api } from './api';
import { likedSongIds, likedSourcesForSong } from './likedSongs';
import { PlaylistCover } from './PlaylistCover';
import { groupSongResults } from './SearchScreen';
import { SongCover } from './SongCover';
import type { Playlist, Song } from './types';
import './search-library.css';

type LibraryData = { playlists: Playlist[]; items: { playlist_id: string; song_id: string }[]; songs: Song[] };
type LibraryScreenProps = { data: LibraryData; refresh: () => void | Promise<void>; openSong: (song: Song, fallback?: Song[], source?: string) => void; addToQueue: (song: Song) => void; selectedPlaylistId?: string; openPlaylist: (playlistId: string) => void; closePlaylist: () => void };
const likedPlaylist: Playlist = { id: 'liked', name: 'Liked Songs', kind: 'liked' };

export function LibraryScreen({ data, refresh, openSong, addToQueue, selectedPlaylistId, openPlaylist, closePlaylist }: LibraryScreenProps) {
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
    <PlaylistDetail playlist={selected} songs={selectedSongs} close={closePlaylist} openSong={openSong} addToQueue={addToQueue} removeSong={removeSong} deletePlaylist={deletePlaylist} pending={pending} error={error} />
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

function PlaylistDetail({ playlist, songs, close, openSong, addToQueue, removeSong, deletePlaylist, pending, error }: { playlist: Playlist; songs: Song[]; close: () => void; openSong: (song: Song, fallback?: Song[], source?: string) => void; addToQueue: (song: Song) => void; removeSong: (playlistId: string, song: Song) => void; deletePlaylist: (playlist: Playlist) => void; pending: boolean; error?: string }) {
  const groups = groupSongResults(songs);
  const queue = groups.map(group => group.primary);
  return <div className="playlist-detail"><button type="button" className="back-button" onClick={close}>‹ <span>Library</span></button><p>PLAYLIST</p><div className="playlist-detail-title"><h1>{playlist.name}</h1>{playlist.kind === 'user' && <button type="button" className="delete-playlist" disabled={pending} onClick={() => deletePlaylist(playlist)}>Delete</button>}</div><div className="section-head"><h2>{songs.length} {songs.length === 1 ? 'song' : 'songs'}</h2></div>{error && <div className="screen-error" role="alert">{error}</div>}<div className="song-list">{groups.map(({ primary, variants }) => <PlaylistSong key={primary.id} playlist={playlist} song={primary} queue={queue} otherVersions={variants.slice(1)} openSong={openSong} addToQueue={addToQueue} removeSong={removeSong} pending={pending} />)}</div>{!songs.length && <div className="empty">This playlist is ready for songs.</div>}</div>;
}

function PlaylistSong({ playlist, song, queue, otherVersions, openSong, addToQueue, removeSong, pending }: { playlist: Playlist; song: Song; queue: Song[]; otherVersions: Song[]; openSong: (song: Song, fallback?: Song[], source?: string) => void; addToQueue: (song: Song) => void; removeSong: (playlistId: string, song: Song) => void; pending: boolean }) {
  const menu = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const closeOutside = (event: PointerEvent) => { if (menu.current?.open && !menu.current.contains(event.target as Node)) menu.current.open = false; };
    const closeOnEscape = (event: KeyboardEvent) => { if (event.key === 'Escape' && menu.current?.open) { menu.current.open = false; menu.current.querySelector('summary')?.focus(); } };
    document.addEventListener('pointerdown', closeOutside);
    document.addEventListener('keydown', closeOnEscape);
    return () => { document.removeEventListener('pointerdown', closeOutside); document.removeEventListener('keydown', closeOnEscape); };
  }, []);
  return <div className="library-song"><button type="button" className="song-card" onClick={() => openSong(song, queue, playlist.name)}><SongCover title={song.title} url={song.album_cover_url} /><span><strong>{song.title}</strong><small>{song.artist}</small></span></button><details ref={menu} className="song-versions-menu playlist-song-menu"><summary aria-label={`Actions for ${song.title}`}>⋮</summary><div><button type="button" onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); addToQueue(song); }}>Add to queue</button>{otherVersions.length > 0 && <><strong>Other versions</strong>{otherVersions.map(version => <button type="button" key={`${version.search_source}-${version.id}`} onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); openSong(version); }}><span>{version.type || 'Chords'}{version.tonality ? ` · ${version.tonality}` : ''}</span><small>{version.votes ?? 0} votes</small></button>)}</>}<button type="button" className="danger" disabled={pending} onClick={event => { event.currentTarget.closest('details')?.removeAttribute('open'); removeSong(playlist.id, song); }}>Remove from playlist</button></div></details></div>;
}

function PlaylistDialog({ dialog, close, submit, pending }: { dialog: { mode: 'create' } | { mode: 'rename'; playlist: Playlist }; close: () => void; submit: (name: string) => void; pending: boolean }) {
  const [name, setName] = useState(dialog.mode === 'rename' ? dialog.playlist.name : '');
  const onSubmit = (event: FormEvent) => { event.preventDefault(); if (name.trim()) submit(name.trim()); };
  return <div className="dialog-backdrop" role="presentation" onMouseDown={close}><form className="playlist-dialog" role="dialog" aria-modal="true" aria-labelledby="playlist-dialog-title" onMouseDown={(event) => event.stopPropagation()} onSubmit={onSubmit}><h2 id="playlist-dialog-title">{dialog.mode === 'create' ? 'New playlist' : 'Rename playlist'}</h2><label htmlFor="playlist-name">Name</label><input id="playlist-name" autoFocus value={name} maxLength={80} onChange={(event) => setName(event.target.value)} /><div><button type="button" onClick={close}>Cancel</button><button className="pill" disabled={pending || !name.trim()}>{pending ? 'Saving…' : 'Save'}</button></div></form></div>;
}
