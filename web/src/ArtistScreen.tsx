import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { InfiniteScrollTrigger } from './InfiniteScrollTrigger';
import { SongActionsMenu } from './SongActionsMenu';
import { SongCard } from './SongCard';
import { useSongListView } from './songListView';
import type { Playlist, Song } from './types';
import './artist.css';

type Props = {
  artist: string;
  currentSong?: Song;
  compact?: boolean;
  onBack?: () => void;
  openSong: (song: Song, fallback?: Song[], source?: string) => void;
  openArtist: (artist: string) => void;
  addToQueue: (song: Song) => void;
  playlists: Playlist[];
  refreshLibrary: () => void | Promise<void>;
  onError: (message: string) => void;
};

/** Normalizes artist labels only for comparison; displayed catalog spelling is preserved. */
export const normalizedArtist = (value: string) => value.trim().toLocaleLowerCase().replace(/\s+/g, ' ');

/** Keeps one version per song ID, preferring the version with the most votes. */
export function preferredArtistSongs(results: Song[]): Song[] {
  const preferred = new Map<string, Song>();
  results.forEach(song => {
    const current = preferred.get(song.id);
    if (!current || (song.votes ?? 0) > (current.votes ?? 0)) preferred.set(song.id, song);
  });
  return [...preferred.values()];
}

/** Keeps exact artist matches and omits the open song by its catalog song ID. */
export function songsByArtist(results: Song[], artist: string, currentSong?: Song): Song[] {
  const expected = normalizedArtist(artist);
  return preferredArtistSongs(results.filter(song => normalizedArtist(song.artist) === expected && song.id !== currentSong?.id));
}

/** Loads catalog-backed artist results for both the full page and the compact reader section. */
export function ArtistScreen({ artist, currentSong, compact = false, onBack, openSong, openArtist, addToQueue, playlists, refreshLibrary, onError }: Props) {
  const [songs, setSongs] = useState<Song[]>([]);
  const [nextToken, setNextToken] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [error, setError] = useState<string>();
  const page = useRef(1);

  const loadFirstPage = () => {
    const controller = new AbortController();
    setLoading(true);
    setError(undefined);
    page.current = 1;
    api.search(artist, 1, undefined, controller.signal)
      .then(result => {
        setSongs(songsByArtist(result.results ?? [], artist, currentSong));
        setNextToken(result.next_token);
      })
      .catch(cause => {
        if (!(cause instanceof DOMException && cause.name === 'AbortError')) setError(cause instanceof Error ? cause.message : 'Could not load this artist.');
      })
      .finally(() => setLoading(false));
    return controller;
  };

  useEffect(() => {
    const controller = loadFirstPage();
    return () => controller.abort();
  }, [artist, currentSong?.id]);

  const loadMore = async () => {
    if (!nextToken || loadingMore) return;
    setLoadingMore(true);
    setError(undefined);
    try {
      const nextPage = page.current + 1;
      const result = await api.search(artist, nextPage, nextToken);
      setSongs(current => preferredArtistSongs([...current, ...songsByArtist(result.results ?? [], artist, currentSong)]));
      setNextToken(result.next_token);
      page.current = nextPage;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load more songs.');
    } finally {
      setLoadingMore(false);
    }
  };

  const source = `More from ${artist}`;
  const songList = useSongListView(songs, artist, 'Catalog order');
  return <section className={compact ? 'artist-more' : 'artist-page'} aria-labelledby={compact ? 'more-from-artist-title' : 'artist-page-title'}>
    {compact ? <div className="section-head"><h2 id="more-from-artist-title">More from {artist}</h2></div> : <>
      <button type="button" className="back-button" onClick={onBack}>‹ <span>Back</span></button>
      <div className="artist-heading"><p>ARTIST</p><h1 id="artist-page-title">{artist}</h1></div>
    </>}
    {loading && <div className="artist-loading" role="status">Loading songs…</div>}
    {error && <div className="screen-error" role="alert"><span>{error}</span><button type="button" onClick={loadFirstPage}>Retry</button></div>}
    {!loading && !error && songs.length === 0 && <p className="artist-empty">No other catalog songs from this artist yet.</p>}
    {!compact && songList.controls}
    {!loading && songs.length > 0 && songList.songs.length === 0 && <p className="artist-empty">No songs match the current filters.</p>}
    <div className="song-list">{songList.songs.map(song => <div className="song-result" key={song.id}>
      <SongCard song={song} openSong={() => openSong(song, songList.songs, source)} openArtist={openArtist} details={[song.tonality, song.type].filter(Boolean).join(' · ')}/>
      <SongActionsMenu song={song} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue}/>
    </div>)}</div>
    {!compact && <InfiniteScrollTrigger hasMore={Boolean(nextToken && !error)} isLoading={loadingMore} onLoad={() => void loadMore()}/>} 
  </section>;
}
