import { useEffect, useState } from 'react';
import { api, isDemo } from './api';
import { SongCover } from './SongCover';
import type { CatalogPlaylist, Song } from './types';

export function CatalogPlaylists({ selectedPlaylistId, openPlaylist, closePlaylist, openSong }: { selectedPlaylistId?: string; openPlaylist: (id: string) => void; closePlaylist: () => void; openSong: (song: Song) => void }) {
  const [playlists, setPlaylists] = useState<CatalogPlaylist[]>([]);
  const [selected, setSelected] = useState<{ playlist: CatalogPlaylist; songs: Song[] }>();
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
    {selected && <><div className="section-head"><h2>{selected.songs.length} {selected.songs.length === 1 ? 'song' : 'songs'}</h2></div><div className="song-list">{selected.songs.map(song => <button type="button" className="song-card" key={song.id} onClick={() => openSong(song)}><SongCover title={song.title} url={song.album_cover_url}/><span><strong>{song.title}</strong><small>{song.artist}</small></span><em aria-hidden="true">›</em></button>)}</div>{selected.songs.length === 0 && <div className="empty">No catalog songs are available in this playlist yet.</div>}</>}
  </div>;

  if (isDemo) return null;
  return <section className="catalog-playlists" aria-labelledby="curated-playlists-title">
    <div className="section-head"><h2 id="curated-playlists-title">Curated playlists</h2>{loading && <i role="status">Loading…</i>}</div>
    {error && <div className="screen-error" role="alert">{error}</div>}
    <div className="catalog-playlist-grid">{playlists.map(playlist => <button type="button" className="catalog-playlist-card" key={playlist.id} onClick={() => openPlaylist(playlist.id)}><span className="catalog-playlist-art" aria-hidden="true">♫</span><strong>{playlist.name}</strong><small>Curated playlist</small></button>)}</div>
  </section>;
}
