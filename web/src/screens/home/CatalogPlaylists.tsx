import { BackButton, ErrorMessage, SectionHead } from '../../components/SharedUI';
import { SongResult } from '../../components/SongResult';
import { useEffect, useRef, useState } from 'react';
import { api, isDemo } from '../../lib/api';
import { InfiniteScrollTrigger } from '../../components/InfiniteScrollTrigger';
import { PlaylistCover } from '../library/PlaylistCover';
import { duplicatePlaylist as createPlaylistCopy } from '../library/playlistMutations';
import { SongActionsMenu } from '../../components/SongActionsMenu';
import { mergeUniqueSongs, songIdentity } from '../../lib/songs/songIdentity';
import { useSongListView } from '../../components/song-list/songListView';
import type { CatalogPlaylist, Playlist, Song } from '../../lib/types';
import '../library/playlist-bulk.css';

export function CatalogPlaylists({ selectedPlaylistId, openPlaylist, closePlaylist, openSong, openArtist, addToQueue, playlists: libraryPlaylists, refreshLibrary, onError }: { selectedPlaylistId?: string; openPlaylist: (id: string) => void; closePlaylist: () => void; openSong: (song: Song, fallback?: Song[], source?: string) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void }) {
  const [playlists, setPlaylists] = useState<CatalogPlaylist[]>([]);
  const [selected, setSelected] = useState<{ playlist: CatalogPlaylist; songs: Song[]; next_token?: string }>();
  const [loading, setLoading] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const paginationAbort = useRef<AbortController>();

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
    if (!selectedPlaylistId || !selected?.next_token || paginationAbort.current) return;
    const controller = new AbortController();
    paginationAbort.current = controller;
    setLoading(true); setError(undefined);
    try {
      const page = await api.catalogPlaylist(selectedPlaylistId, selected.next_token, controller.signal);
      setSelected(current => current ? { ...page, songs: mergeUniqueSongs(current.songs, page.songs) } : page);
    } catch (cause) {
      if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError(cause instanceof Error ? cause.message : 'Could not load more songs.');
    } finally {
      if (paginationAbort.current === controller) { paginationAbort.current = undefined; setLoading(false); }
    }
  };

  useEffect(() => {
    paginationAbort.current?.abort(); paginationAbort.current = undefined;
    if (!selectedPlaylistId) { setSelected(undefined); setError(undefined); return; }
    let active = true;
    setLoading(true); setError(undefined); setSelected(undefined);
    api.catalogPlaylist(selectedPlaylistId).then(result => { if (active) setSelected({ ...result, songs: mergeUniqueSongs([], result.songs) }); })
      .catch(cause => { if (active) setError(cause instanceof Error ? cause.message : 'Could not load this playlist.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; paginationAbort.current?.abort(); paginationAbort.current = undefined; };
  }, [selectedPlaylistId]);

  const songList = useSongListView(selected?.songs ?? [], selectedPlaylistId ?? '', 'Playlist order');

  const duplicate = async () => {
    if (!selectedPlaylistId || !selected || duplicating) return;
    setDuplicating(true); setError(undefined); setNotice(undefined);
    try {
      let songs = selected.songs, nextToken = selected.next_token;
      while (nextToken) {
        const page = await api.catalogPlaylist(selectedPlaylistId, nextToken);
        songs = mergeUniqueSongs(songs, page.songs);
        nextToken = page.next_token;
      }
      const copy = await createPlaylistCopy(api, selected.playlist.name, songs);
      await refreshLibrary();
      setNotice(`Created “${copy.name}” with ${songs.length} ${songs.length === 1 ? 'song' : 'songs'}.`);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not duplicate this playlist.');
    } finally {
      setDuplicating(false);
    }
  };

  if (selectedPlaylistId) return <div className="playlist-detail catalog-playlist-detail">
    <div className="playlist-detail-title"><BackButton onClick={closePlaylist}>Home</BackButton><h1>{selected?.playlist.name ?? selectedPlaylistId}</h1>{selected && <button type="button" disabled={duplicating} onClick={() => void duplicate()}>{duplicating ? 'Duplicating…' : 'Duplicate'}</button>}</div>
    {loading && !selected && <div className="catalog-loading" role="status">Loading songs…</div>}
    {notice && <div className="playlist-notice" role="status">{notice}</div>}
    {error && <ErrorMessage message={error} onRetry={selected?.next_token ? () => void loadMore() : undefined} />}
    {selected && <>{songList.controls}<SectionHead title={songList.isFiltered ? `${songList.songs.length} of ${selected.songs.length} songs` : `${selected.songs.length} songs shown`} /><div className="song-list">{songList.songs.map(song => <SongResult key={songIdentity(song)} song={song} openSong={() => openSong(song, selected.songs, selected.playlist.name)} openArtist={openArtist} menu={<SongActionsMenu song={song} playlists={libraryPlaylists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue}/>} />)}</div>{selected.songs.length === 0 && <div className="empty">No catalog songs are available in this playlist yet.</div>}{selected.songs.length > 0 && songList.songs.length === 0 && <div className="empty">No songs match the current filters.</div>}<InfiniteScrollTrigger hasMore={Boolean(selected.next_token && !error)} isLoading={loading} onLoad={() => void loadMore()}/></>}
  </div>;

  if (isDemo) return null;
  return <section className="catalog-playlists" aria-labelledby="curated-playlists-title">
    <SectionHead id="curated-playlists-title" title="Curated playlists" status={loading ? 'Loading…' : undefined} />
    {error && <ErrorMessage message={error} />}
    <div className="catalog-playlist-grid">{playlists.map(playlist => <button type="button" className="catalog-playlist-card" key={playlist.id} onClick={() => openPlaylist(playlist.id)}><PlaylistCover playlist={{ ...playlist, kind: 'user' }} songs={playlist.preview_songs ?? []} size="large"/><strong>{playlist.name}</strong><small>Curated playlist</small></button>)}</div>
  </section>;
}
