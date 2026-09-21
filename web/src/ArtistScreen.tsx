import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { InfiniteScrollTrigger } from './InfiniteScrollTrigger';
import { mergeUniqueSongs } from './songIdentity';
import { SongActionsMenu } from './SongActionsMenu';
import { SongCard } from './SongCard';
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

/** Keeps exact artist matches and omits every catalog/provider version of the open song. */
export function songsByArtist(results: Song[], artist: string, currentSong?: Song): Song[] {
  const expected = normalizedArtist(artist);
  const currentTitle = currentSong?.title.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  return results.filter(song => {
    if (normalizedArtist(song.artist) !== expected) return false;
    if (!currentSong) return true;
    const sameId = song.id === currentSong.id;
    const sameTitle = song.title.trim().toLocaleLowerCase().replace(/\s+/g, ' ') === currentTitle;
    return !sameId && !sameTitle;
  });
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
  }, [artist, currentSong?.id, currentSong?.title]);

  const loadMore = async () => {
    if (!nextToken || loadingMore) return;
    setLoadingMore(true);
    setError(undefined);
    try {
      const nextPage = page.current + 1;
      const result = await api.search(artist, nextPage, nextToken);
      setSongs(current => mergeUniqueSongs(current, songsByArtist(result.results ?? [], artist, currentSong)));
      setNextToken(result.next_token);
      page.current = nextPage;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Could not load more songs.');
    } finally {
      setLoadingMore(false);
    }
  };

  const source = `More from ${artist}`;
  return <section className={compact ? 'artist-more' : 'artist-page'} aria-labelledby={compact ? 'more-from-artist-title' : 'artist-page-title'}>
    {compact ? <div className="section-head"><h2 id="more-from-artist-title">More from {artist}</h2></div> : <>
      <button type="button" className="back-button" onClick={onBack}>‹ <span>Back</span></button>
      <div className="artist-heading"><p>ARTIST</p><h1 id="artist-page-title">{artist}</h1></div>
    </>}
    {loading && <div className="artist-loading" role="status">Loading songs…</div>}
    {error && <div className="screen-error" role="alert"><span>{error}</span><button type="button" onClick={loadFirstPage}>Retry</button></div>}
    {!loading && !error && songs.length === 0 && <p className="artist-empty">No other catalog songs from this artist yet.</p>}
    <div className="song-list">{songs.map(song => <div className="song-result" key={`${song.id}-${song.source_url ?? ''}`}>
      <SongCard song={song} openSong={() => openSong(song, songs, source)} openArtist={openArtist} details={[song.tonality, song.type].filter(Boolean).join(' · ')}/>
      <SongActionsMenu song={song} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue}/>
    </div>)}</div>
    {!compact && <InfiniteScrollTrigger hasMore={Boolean(nextToken && !error)} isLoading={loadingMore} onLoad={() => void loadMore()}/>} 
  </section>;
}
