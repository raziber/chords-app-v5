import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { InfiniteScrollTrigger } from './InfiniteScrollTrigger';
import { groupSongResults, songGroupKey } from './SearchScreen';
import { SongActionsMenu } from './SongActionsMenu';
import { SongCard } from './SongCard';
import { normalizedSourceUrl } from './songIdentity';
import { recommendSimilarSongs } from './recommendations';
import { useSongListView } from './songListView';
import type { ArtistSongsResponse, Playlist, PlaylistItem, SavedArtist, Song } from './types';
import './artist.css';

type Props = {
  artist: string;
  currentSong?: Song;
  librarySongs?: Song[];
  libraryItems?: PlaylistItem[];
  history?: Song[];
  discovery?: number;
  compact?: boolean;
  onBack?: () => void;
  openSong: (song: Song, fallback?: Song[], source?: string) => void;
  openArtist: (artist: string) => void;
  addToQueue: (song: Song) => void;
  playlists: Playlist[];
  savedArtists: SavedArtist[];
  refreshLibrary: () => void | Promise<void>;
  onError: (message: string) => void;
};

/** Mirrors the backend artist key normalization for exact alias comparisons. */
export const normalizedArtist = (value: string) => value.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim().replace(/\s+/g, ' ');

const sourceOf = (song: Song): NonNullable<Song['search_source']> => song.search_source ?? 'catalog';
const songIdentity = (song: Song) => {
  const source = sourceOf(song);
  return normalizedSourceUrl(song.source_url) ?? `${source}:${song.id}`;
};
const sourceNames = { catalog: 'Catalog', 'ultimate-guitar': 'Ultimate Guitar', tab4u: 'Tab4U' };
export const artistSongSourceLabel = (song: Song, versions: Song[] = []) => [...new Set([song, ...versions].flatMap(item => item.source_attributions?.length ? item.source_attributions : [sourceOf(item)]))].map(source => sourceNames[source]).join(' · ');

/** Merges repeated source URLs while preferring catalog data and retaining every attribution. */
export function mergeArtistSongs(current: Song[], incoming: Song[]): Song[] {
  const preferred = new Map<string, Song>();
  [...current, ...incoming].forEach(song => {
    const key = songIdentity(song);
    const existing = preferred.get(key);
    if (!existing) {
      preferred.set(key, song);
      return;
    }
    const attributions = [...new Set([...(existing.source_attributions ?? [sourceOf(existing)]), ...(song.source_attributions ?? [sourceOf(song)])])];
    const chosen = sourceOf(song) === 'catalog' && sourceOf(existing) !== 'catalog' || sourceOf(song) === sourceOf(existing) && (song.votes ?? 0) > (existing.votes ?? 0) ? song : existing;
    const hasMergedAttribution = Boolean(existing.source_attributions || song.source_attributions || attributions.length > 1);
    preferred.set(key, hasMergedAttribution ? { ...chosen, source_attributions: attributions } : chosen);
  });
  return [...preferred.values()];
}

/** Deduplicates artist result pages using source URLs, keeping provider versions distinct. */
export function preferredArtistSongs(results: Song[]): Song[] { return mergeArtistSongs([], results); }

/** Includes canonical artist aliases and excludes only the current source-specific song. */
export function songsByArtist(results: Song[], artist: string, currentSong?: Song, aliases: string[] = []): Song[] {
  const expected = new Set([artist, ...aliases].map(normalizedArtist));
  const currentIdentity = currentSong ? songIdentity(currentSong) : undefined;
  return preferredArtistSongs(results.filter(song => expected.has(normalizedArtist(song.artist)) && songIdentity(song) !== currentIdentity));
}

function partialSources(response?: ArtistSongsResponse) {
  return Object.entries(response?.sources ?? {}).filter(([, source]) => source?.status === 'unavailable').map(([key]) => key === 'ug' ? 'Ultimate Guitar' : key === 'tab4u' ? 'Tab4U' : 'catalog');
}

/** Older or partial artist responses may omit metadata while still containing useful songs. */
export function artistAliases(artist?: ArtistSongsResponse['artist']): string[] { return artist?.aliases ?? []; }

/** Displays the backend's stable merged artist pages in both the full page and reader preview. */
export function ArtistScreen({ artist, currentSong, librarySongs = [], libraryItems = [], history = [], discovery = 50, compact = false, onBack, openSong, openArtist, addToQueue, playlists, savedArtists, refreshLibrary, onError }: Props) {
  const [songs, setSongs] = useState<Song[]>([]);
  const [artistData, setArtistData] = useState<ArtistSongsResponse['artist']>();
  const [nextToken, setNextToken] = useState<string>();
  const [partial, setPartial] = useState(false);
  const [failedSources, setFailedSources] = useState<string[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [retryingSources, setRetryingSources] = useState(false);
  const [retryError, setRetryError] = useState<string>();
  const [error, setError] = useState<string>();
  const [moreError, setMoreError] = useState<string>();
  const requestSerial = useRef(0);
  const savedKey = artistData?.key ?? normalizedArtist(artist);
  const isSaved = savedArtists.some(item => item.key === savedKey);
  const toggleSaved = async () => {
    try {
      if (isSaved) await api.removeSavedArtist(savedKey);
      else await api.saveArtist(savedKey, artistData?.name || artist);
      await refreshLibrary();
    } catch (cause) { onError(cause instanceof Error ? cause.message : 'Could not update saved artists.'); }
  };

  const loadFirstPage = () => {
    const controller = new AbortController();
    const serial = ++requestSerial.current;
    setLoading(true);
    setError(undefined);
    setMoreError(undefined);
    api.artistSongs(artist, undefined, controller.signal)
      .then(result => {
        if (serial !== requestSerial.current) return;
        setArtistData(result.artist ?? { name: artist, aliases: [] });
        setSongs(songsByArtist(result.results ?? [], artist, currentSong, artistAliases(result.artist)));
        setNextToken(result.next_token);
        setPartial(Boolean(result.partial));
        setFailedSources(partialSources(result));
      })
      .catch(cause => {
        if (serial === requestSerial.current && !(cause instanceof DOMException && cause.name === 'AbortError')) setError(cause instanceof Error ? cause.message : 'Could not load this artist.');
      })
      .finally(() => { if (serial === requestSerial.current) setLoading(false); });
    return controller;
  };

  useEffect(() => {
    const controller = loadFirstPage();
    return () => { requestSerial.current++; controller.abort(); };
  }, [artist, currentSong?.id, currentSong?.search_source, currentSong?.source_url]);

  const loadMore = async () => {
    if (!nextToken || loadingMore) return;
    const serial = requestSerial.current;
    setLoadingMore(true);
    setMoreError(undefined);
    try {
      const result = await api.artistSongs(artist, nextToken);
      if (serial !== requestSerial.current) return;
      setSongs(current => mergeArtistSongs(current, songsByArtist(result.results ?? [], artist, currentSong, artistData?.aliases ?? artistAliases(result.artist))));
      setNextToken(result.next_token);
      setPartial(current => current || Boolean(result.partial));
      setFailedSources(current => [...new Set([...current, ...partialSources(result)])]);
    } catch (cause) {
      if (serial === requestSerial.current) setMoreError(cause instanceof Error ? cause.message : 'Could not load more songs.');
    } finally {
      if (serial === requestSerial.current) setLoadingMore(false);
    }
  };

  /** Retries unavailable providers at their current cursor while preserving loaded rows. */
  const retryUnavailableSources = async () => {
    if (retryingSources) return;
    const serial = requestSerial.current;
    setRetryingSources(true);
    setRetryError(undefined);
    try {
      const result = await api.artistSongs(artist, nextToken);
      if (serial !== requestSerial.current) return;
      setSongs(current => mergeArtistSongs(current, songsByArtist(result.results ?? [], artist, currentSong, artistData?.aliases ?? artistAliases(result.artist))));
      setPartial(Boolean(result.partial));
      setFailedSources(partialSources(result));
      setArtistData(result.artist);
      setNextToken(result.next_token);
    } catch (cause) {
      if (serial === requestSerial.current) setRetryError(cause instanceof Error ? cause.message : 'Could not retry unavailable sources.');
    } finally {
      if (serial === requestSerial.current) setRetryingSources(false);
    }
  };

  const source = currentSong ? 'Similar songs' : `More from ${artist}`;
  const candidates = currentSong ? mergeArtistSongs(songs, librarySongs) : songs;
  const rankedSongs = currentSong ? recommendSimilarSongs(currentSong, candidates, { history, playlistItems: libraryItems, discovery }) : candidates;
  const songGroups = groupSongResults(rankedSongs);
  const groupsByKey = new Map(songGroups.map(group => [songGroupKey(group.primary), group]));
  const songList = useSongListView(songGroups.map(group => group.primary), `${artist}:${currentSong?.id ?? 'artist'}`, currentSong ? 'Recommended' : 'Relevance', { showEmptyFilters: true });
  const emptyMessage = partial ? `No songs from available sources for ${artist} yet.` : `No songs from ${artist} yet.`;
  const visibleGroups = songList.songs.map(song => groupsByKey.get(songGroupKey(song))).filter((group): group is NonNullable<typeof group> => Boolean(group));
  return <section className={compact ? 'artist-more' : 'artist-page'} aria-labelledby={compact ? 'more-from-artist-title' : 'artist-page-title'}>
    {compact ? <div className="section-head"><h2 id="more-from-artist-title">Similar songs</h2></div> : <>
      <button type="button" className="back-button" onClick={onBack}>‹ <span>Back</span></button>
      <div className="artist-heading"><p>ARTIST</p><h1 id="artist-page-title">{artistData?.name || artist}</h1><button type="button" onClick={() => void toggleSaved()}>{isSaved ? 'Saved to library' : 'Save artist'}</button></div>
    </>}
    {partial && !error && <div className="artist-source-status" role="status"><span>Some sources are unavailable{failedSources.length ? ` (${failedSources.join(', ')})` : ''}. Results from available sources are shown.</span><button type="button" disabled={retryingSources} onClick={() => void retryUnavailableSources()}>{retryingSources ? 'Retrying…' : 'Retry unavailable sources'}</button></div>}
    {retryError && <div className="screen-error" role="alert"><span>{retryError}</span><button type="button" onClick={() => void retryUnavailableSources()}>Retry</button></div>}
    {loading && <div className="artist-loading" role="status">Loading songs…</div>}
    {error && <div className="screen-error" role="alert"><span>{error}</span><button type="button" onClick={loadFirstPage}>Retry</button></div>}
    {moreError && <div className="screen-error" role="alert"><span>{moreError}</span><button type="button" onClick={() => void loadMore()}>Retry</button></div>}
    {!loading && !error && songs.length === 0 && (!currentSong || candidates.length === 0) && <p className="artist-empty">{currentSong ? 'No similar songs found yet.' : emptyMessage}</p>}
    {songList.controls}
    {!loading && songs.length > 0 && songList.songs.length === 0 && <p className="artist-empty">No songs match the current filters.</p>}
    <div className="song-list">{visibleGroups.map(group => { const song = group.primary; return <div className="song-result" key={songGroupKey(song)}>
      <SongCard song={song} openSong={() => openSong(song, songList.songs, source)} openArtist={openArtist} details={[song.tonality, song.type].filter(Boolean).join(' · ')} source={artistSongSourceLabel(song, group.variants.slice(1))}/>
      <SongActionsMenu song={song} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue} otherVersions={group.variants.slice(1)} openVersion={version => openSong(version, songList.songs, source)}/>
    </div>; })}</div>
    <InfiniteScrollTrigger hasMore={Boolean(nextToken && !partial)} isLoading={loadingMore || retryingSources} onLoad={() => void loadMore()}/>
  </section>;
}
