import { BackButton, ErrorMessage } from './SharedUI';
import { useEffect, useRef, useState } from 'react';
import { api, isDemo } from './api';
import { InfiniteScrollTrigger } from './InfiniteScrollTrigger';
import { CatalogPlaylistSkeletonCard, readCatalogPlaceholderCount, saveCatalogPlaceholderCount, showHomeLoadingSkeletons, useHomeLayoutReservation } from './HomeLoadingSkeletons';
import { PlaylistCover } from './PlaylistCover';
import { duplicatePlaylist as createPlaylistCopy } from './playlistMutations';
import { SongActionsMenu } from './SongActionsMenu';
import { SongCard } from './SongCard';
import { SwipeableSongRow } from './SwipeableSongRow';
import { mergeUniqueSongs, songIdentity } from './songIdentity';
import { useSongListView } from './songListView';
import type { CatalogPlaylist, Playlist, Song } from './types';
import './playlist-bulk.css';

export function CatalogPlaylists({ homeVisit = 0, selectedPlaylistId, openPlaylist, closePlaylist, openSong, openArtist, addToQueue, playlists: libraryPlaylists, refreshLibrary, onError }: { homeVisit?: number; selectedPlaylistId?: string; openPlaylist: (id: string) => void; closePlaylist: () => void; openSong: (song: Song, fallback?: Song[], source?: string) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void }) {
  const [playlists, setPlaylists] = useState<CatalogPlaylist[]>([]);
  const [catalogLoading, setCatalogLoading] = useState(!isDemo);
  const [catalogError, setCatalogError] = useState<string>();
  const [placeholderCount, setPlaceholderCount] = useState(() => readCatalogPlaceholderCount());
  const [selected, setSelected] = useState<{ playlist: CatalogPlaylist; songs: Song[]; next_token?: string }>();
  const [loading, setLoading] = useState(false);
  const [duplicating, setDuplicating] = useState(false);
  const [error, setError] = useState<string>();
  const [notice, setNotice] = useState<string>();
  const paginationAbort = useRef<AbortController>();

  useEffect(() => {
    if (isDemo || selectedPlaylistId) return;
    let active = true;
    setCatalogLoading(true); setCatalogError(undefined);
    api.catalogPlaylists().then(result => {
      if (!active) return;
      setPlaylists(result.playlists);
      setPlaceholderCount(result.playlists.length);
      saveCatalogPlaceholderCount(result.playlists.length);
      setCatalogLoading(false);
    }).catch(cause => {
      if (!active) return;
      setCatalogError(cause instanceof Error ? cause.message : 'Could not load curated playlists.');
      setCatalogLoading(false);
    });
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

  const showSkeletons = !isDemo && !selectedPlaylistId && showHomeLoadingSkeletons(catalogLoading, playlists.length, Boolean(catalogError));
  const catalogSlotCount = useHomeLayoutReservation(homeVisit, showSkeletons, placeholderCount, playlists.length, Boolean(catalogError));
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

  if (selectedPlaylistId) {
    const preview = playlists.find(item => item.id === selectedPlaylistId);
    const displayPlaylist: Playlist = {
      id: selected?.playlist.id ?? selectedPlaylistId,
      name: selected?.playlist.name ?? preview?.name ?? selectedPlaylistId,
      kind: 'user',
    };
    const coverSongs = selected?.songs ?? preview?.preview_songs ?? [];
    const countLabel = selected
      ? (songList.isFiltered
        ? `${songList.songs.length} of ${selected.songs.length} songs`
        : `${selected.songs.length} ${selected.songs.length === 1 ? 'song' : 'songs'} shown`)
      : 'Curated playlist';

    return <div className="playlist-detail catalog-playlist-detail">
      <div className="playlist-detail-nav">
        <BackButton onClick={closePlaylist}>Home</BackButton>
      </div>
      <div className="playlist-detail-header">
        <PlaylistCover playlist={displayPlaylist} songs={coverSongs} size="large" />
        <div className="playlist-detail-info">
          <h1>{displayPlaylist.name}</h1>
          <div className="playlist-detail-meta">
            <span className="playlist-detail-count">{countLabel}</span>
            {selected && <div className="playlist-detail-actions">
              <button type="button" className="playlist-action-button" disabled={duplicating} onClick={() => void duplicate()}>{duplicating ? 'Duplicating…' : 'Duplicate'}</button>
            </div>}
          </div>
        </div>
      </div>
      {loading && !selected && <div className="catalog-loading" role="status">Loading songs…</div>}
      {notice && <div className="playlist-notice" role="status">{notice}</div>}
      {error && <ErrorMessage message={error} onRetry={selected?.next_token ? () => void loadMore() : undefined} />}
      {selected && <>{songList.controls}<div className="song-list">{songList.songs.map(song => <SwipeableSongRow className="song-result" key={songIdentity(song)} onSwipeQueue={() => addToQueue(song)}><SongCard song={song} openSong={() => openSong(song, selected.songs, selected.playlist.name)} openArtist={openArtist}/><SongActionsMenu song={song} playlists={libraryPlaylists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue}/></SwipeableSongRow>)}</div>{selected.songs.length === 0 && <div className="empty">No catalog songs are available in this playlist yet.</div>}{selected.songs.length > 0 && songList.songs.length === 0 && <div className="empty">No songs match the current filters.</div>}<InfiniteScrollTrigger hasMore={Boolean(selected.next_token && !error)} isLoading={loading} onLoad={() => void loadMore()}/></>}
    </div>;
  }

  if (isDemo) return null;
  return <section className="catalog-playlists" aria-labelledby="curated-playlists-title" aria-busy={catalogLoading || undefined}>
    <div className="section-head"><h2 id="curated-playlists-title">Playlists</h2></div>
    {catalogError && <ErrorMessage message={catalogError} />}
    {showSkeletons && <span className="home-loading-status" role="status">Loading playlists…</span>}
    <div className="catalog-playlist-grid">
      {Array.from({ length: catalogSlotCount }, (_, index) => {
        const playlist = playlists[index];
        return <div className="home-playlist-slot" key={index}>
          {playlist ? <button type="button" className="catalog-playlist-card" key={playlist.id} onClick={() => openPlaylist(playlist.id)}><PlaylistCover playlist={{ ...playlist, kind: 'user' }} songs={playlist.preview_songs ?? []} size="large"/><strong>{playlist.name}</strong><small>Curated playlist</small></button>
            : showSkeletons ? <CatalogPlaylistSkeletonCard /> : <div className="catalog-playlist-card home-layout-spacer" aria-hidden="true"><div className="playlist-cover playlist-cover-large" /><strong /><small /></div>}
        </div>;
      })}
    </div>
    {!catalogLoading && !catalogError && playlists.length === 0 && <div className="empty">No curated playlists are available yet.</div>}
  </section>;
}
