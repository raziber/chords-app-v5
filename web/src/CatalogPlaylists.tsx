import { useEffect, useState } from 'react';
import { api, isDemo } from './api';
import { PlaylistCover } from './PlaylistCover';
import { SongActionsMenu } from './SongActionsMenu';
import { SongCover } from './SongCover';
import type { CatalogPlaylist, Playlist, Song } from './types';

export function CatalogPlaylists({ selectedPlaylistId, openPlaylist, closePlaylist, openSong, playNext, addToQueue, playlists: libraryPlaylists, refreshLibrary, onError }: { selectedPlaylistId?: string; openPlaylist: (id: string) => void; closePlaylist: () => void; openSong: (song: Song, fallback?: Song[], source?: string) => void; playNext: (song: Song) => void; addToQueue: (song: Song) => void; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void }) {
  const [playlists, setPlaylists] = useState<CatalogPlaylist[]>([]);
  const [selected, setSelected] = useState<{ playlist: CatalogPlaylist; songs: Song[]; next_token?: string }>();
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string>();

  useEffect(() => {
    if (isDemo || selectedPlaylistId) return;
    let active = true;
    setLoading(true);
    api.catalogPlaylists().then(result => { if (active) setPlaylists(result.playlists); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load curated playlists.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [selectedPlaylistId]);

  const loadMore = async () => {
    if (!selectedPlaylistId || !selected?.next_token || loading) return;
    setLoading(true); setError(undefined);
    try {
      const page = await api.catalogPlaylist(selectedPlaylistId, selected.next_token);
      setSelected(current => current ? { ...page, songs: [...current.songs, ...page.songs] } : page);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load more songs.');
    } finally { setLoading(false); }
  };

  useEffect(() => {
    if (!selectedPlaylistId) { setSelected(undefined); setError(undefined); return; }
    let active = true;
    setLoading(true); setError(undefined); setSelected(undefined);
    api.catalogPlaylist(selectedPlaylistId).then(result => { if (active) setSelected(result); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load this playlist.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [selectedPlaylistId]);

  if (selectedPlaylistId) return <div className="playlist-detail catalog-playlist-detail">
    <button type="button" className="back-button" onClick={closePlaylist}>‹ <span>Home</span></button>
    <p>CURATED PLAYLIST</p>
    <div className="playlist-detail-title"><h1>{selected?.playlist.name ?? selectedPlaylistId}</h1></div>
    {loading && <div className="catalog-loading" role="status">Loading songs…</div>}
    {error && <div className="screen-error" role="alert">{error}</div>}
    {selected && <><div className="section-head"><h2>{selected.songs.length} songs shown</h2></div><div className="song-list">{selected.songs.map((song, index) => <div className="song-result" key={`${song.id}-${index}`}><button type="button" className="song-card" onClick={() => openSong(song, selected.songs, selected.playlist.name)}><SongCover title={song.title} url={song.album_cover_url}/><span><strong>{song.title}</strong><small>{song.artist}</small></span></button><SongActionsMenu song={song} playlists={libraryPlaylists} refreshLibrary={refreshLibrary} onError={onError} playNext={playNext} addToQueue={addToQueue}/></div>)}</div>{selected.songs.length === 0 && <div className="empty">No catalog songs are available in this playlist yet.</div>}{selected.next_token && <button type="button" className="more" disabled={loading} onClick={() => void loadMore()}>{loading ? 'Loading…' : 'Show more'}</button>}</>}
  </div>;

  if (isDemo) return null;
  return <section className="catalog-playlists" aria-labelledby="curated-playlists-title">
    <div className="section-head"><h2 id="curated-playlists-title">Curated playlists</h2>{loading && <i role="status">Loading…</i>}</div>
    {error && <div className="screen-error" role="alert">{error}</div>}
    <div className="catalog-playlist-grid">{playlists.map(playlist => <button type="button" className="catalog-playlist-card" key={playlist.id} onClick={() => openPlaylist(playlist.id)}><PlaylistCover playlist={{ ...playlist, kind: 'user' }} songs={playlist.preview_songs ?? []} size="large"/><strong>{playlist.name}</strong><small>Curated playlist</small></button>)}</div>
  </section>;
}
