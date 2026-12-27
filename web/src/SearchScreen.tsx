import { SearchField, ErrorMessage } from './SharedUI';
import { useEffect, useMemo, useRef, useState } from 'react';
import { api, isDemo } from './api';
import { ArtistCover } from './ArtistCover';
import { CatalogPlaylists } from './CatalogPlaylists';
import { showHomeLoadingSkeletons, SuggestedSkeletonRow, useHomeLayoutReservation } from './HomeLoadingSkeletons';
import { InfiniteScrollTrigger } from './InfiniteScrollTrigger';
import { displayChordName } from './music';
import { loadRecommendationPool, peekRecommendationPool, type RecommendationPool } from './recommendationPool';
import { selectHomeSuggestionSnapshot, loadCachedHomeSuggestions, saveCachedHomeSuggestions, type HomeSuggestionSnapshot } from './homeSuggestionsCache';
import { buildHomeSuggestions } from './recommendations';
import { loadSearchHistory, recordSearch, saveSearchHistory } from './searchHistory';
import { mergeUniqueSongs, normalizedSourceUrl, songIdentity } from './songIdentity';
import { SongActionsMenu } from './SongActionsMenu';
import { SongCard } from './SongCard';
import { SongCover } from './SongCover';
import { SwipeableSongRow } from './SwipeableSongRow';
import { useSongListView } from './songListView';
import type { Playlist, PlaylistItem, Song } from './types';
import './search-library.css';

type CatalogResponse = { results?: Song[]; next_token?: string };
type UgResponse = { results?: Song[]; hasMore?: boolean };
export type SongResultGroup = { primary: Song; variants: Song[] };
export type LiveSearchProvider = 'ultimate-guitar' | 'tab4u';
export { mergeUniqueSongs, normalizedSourceUrl } from './songIdentity';

const UG_TRAILING_SEGMENT = /-(?:ver-\d+|\d+|chords|tab|tabs|bass|ukulele|official|tab-pro|pro|guitar-pro|power|drums|video)$/i;

export function songGroupKey(song: Song): string {
  const title = song.title.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  const artist = song.artist.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  if (title && artist) return `song:${artist}|${title}`;
  const sourceUrl = normalizedSourceUrl(song.source_url);
  if (sourceUrl) {
    const tabIndex = sourceUrl.indexOf('/tab/');
    if (tabIndex >= 0) {
      let slug = sourceUrl.slice(tabIndex).split(/[?#]/, 1)[0];
      while (UG_TRAILING_SEGMENT.test(slug)) slug = slug.replace(UG_TRAILING_SEGMENT, '');
      return `ug:${slug.toLocaleLowerCase()}`;
    }
  }
  return `id:${song.id}`;
}

export function groupSongResults(results: Song[]): SongResultGroup[] {
  const groups = new Map<string, Song[]>();
  results.forEach(song => {
    const key = songGroupKey(song);
    groups.set(key, [...(groups.get(key) ?? []), song]);
  });
  return [...groups.values()].map(variants => {
    const catalogVariants = variants.filter(song => song.search_source === 'catalog');
    const preferredVariants = catalogVariants.length > 0 ? catalogVariants : variants;
    const sorted = [...preferredVariants].sort((a, b) => (b.votes ?? 0) - (a.votes ?? 0) || (a.type ?? '').localeCompare(b.type ?? ''));
    return { primary: sorted[0], variants: sorted };
  });
}

/** Returns distinct artist names represented by results and matching the active query. */
export function matchingArtists(results: Song[], query: string): string[] {
  const term = query.trim().toLocaleLowerCase().replace(/\s+/g, ' ');
  if (!term) return [];
  const artists = new Map<string, string>();
  results.forEach(song => {
    const name = song.artist.trim();
    const normalized = name.toLocaleLowerCase().replace(/\s+/g, ' ');
    if (name && normalized.includes(term) && !artists.has(normalized)) artists.set(normalized, name);
  });
  return [...artists.entries()]
    .sort(([left], [right]) => Number(right === term) - Number(left === term) || left.localeCompare(right))
    .slice(0, 8)
    .map(([, name]) => name);
}

export function liveSearchProvider(query: string): LiveSearchProvider {
  return /[\u0590-\u05ff]/.test(query) ? 'tab4u' : 'ultimate-guitar';
}

export function ultimateGuitarSearchUrl(query: string): string {
  return `https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(query.trim())}`;
}

/** The home song list is omitted until a search, a result, or a loading or error state exists. */
export function showHomeSongSection(query: string, resultCount: number, pending: boolean, failed: boolean): boolean {
  return Boolean(query.trim() || resultCount || pending || failed);
}

const errorMessage = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback;
const wasAborted = (cause: unknown) => cause instanceof DOMException && cause.name === 'AbortError';

export function liveSearchFailureMessage(catalogSucceeded: boolean): string {
  return catalogSucceeded ? 'Ultimate Guitar search is unavailable right now. Try the direct UG link below.' : 'Search is unavailable right now. Try the direct UG link below.';
}

export function SearchScreen({ query, onQueryChange, openSong, openArtist, addToQueue, playlists, librarySongs = [], libraryItems = [], history = [], recommendationDiscovery = 50, recommendationsReady = true, homeVisible = true, homeVisit = 0, refreshLibrary, onError, selectedPlaylistId, openPlaylist, closePlaylist }: { query: string; onQueryChange: (value: string) => void; openSong: (song: Song, fallback?: Song[], source?: string) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; playlists: Playlist[]; librarySongs?: Song[]; libraryItems?: PlaylistItem[]; history?: Song[]; recommendationDiscovery?: number; recommendationsReady?: boolean; homeVisible?: boolean; homeVisit?: number; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void; selectedPlaylistId?: string; openPlaylist: (id: string) => void; closePlaylist: () => void }) {
  const [results, setResults] = useState<Song[]>([]);
  const [nextToken, setNextToken] = useState<string>(), [ugHasMore, setUgHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false), [isSearchingLive, setIsSearchingLive] = useState(false), [isLoadingMore, setIsLoadingMore] = useState(false), [error, setError] = useState<string>();
  const [suggestionPool, setSuggestionPool] = useState<RecommendationPool>(peekRecommendationPool);
  const cachedSuggestions = useMemo(() => isDemo ? undefined : loadCachedHomeSuggestions(), [homeVisit]);
  const [suggestionSnapshot, setSuggestionSnapshot] = useState<HomeSuggestionSnapshot>();
  const [settledPoolKey, setSettledPoolKey] = useState<string>();
  const [timedOutVisit, setTimedOutVisit] = useState<number>();
  const requestId = useRef(0), catalogPage = useRef(1), ugPage = useRef(1);
  const requestAbort = useRef<AbortController>(), paginationAbort = useRef<AbortController>();

  const search = async (term: string, id = ++requestId.current) => {
    requestAbort.current?.abort(); paginationAbort.current?.abort(); paginationAbort.current = undefined;
    const controller = new AbortController(); requestAbort.current = controller;
    catalogPage.current = 1; ugPage.current = 1; setIsLoading(true); setIsSearchingLive(false); setIsLoadingMore(false); setError(undefined); setNextToken(undefined); setUgHasMore(false);
    let catalogSucceeded = false;
    let catalogHasResults = false;
    const provider = term.trim() ? liveSearchProvider(term) : undefined;
    if (provider && id === requestId.current) saveSearchHistory(recordSearch(loadSearchHistory(), term));
    const tab4uRequest = provider === 'tab4u' ? api.searchTab4u(term, controller.signal) : undefined;
    const ugRequest = provider === 'ultimate-guitar' ? api.searchUg(term, 1, controller.signal) : undefined;
    if (provider) setIsSearchingLive(true);
    try {
      const catalog: CatalogResponse = await api.search(term, 1, undefined, controller.signal);
      if (id !== requestId.current) return;
      catalogSucceeded = true; catalogHasResults = Boolean(catalog.results?.length); setResults(mergeUniqueSongs([], catalog.results ?? [])); setNextToken(catalog.next_token); setIsLoading(false);
    } catch (cause) { if (id !== requestId.current || wasAborted(cause)) return; }
    if (!catalogSucceeded) setResults([]);
    if (!term.trim()) { if (id === requestId.current) setIsLoading(false); return; }
    try {
      if (tab4uRequest) {
        const tab4u = await tab4uRequest;
        if (id === requestId.current) setResults(current => mergeUniqueSongs(current, tab4u.results ?? []));
      } else if (ugRequest) {
        const ug: UgResponse = await ugRequest;
        if (id === requestId.current) { setResults(current => mergeUniqueSongs(current, ug.results ?? [])); setUgHasMore(Boolean(ug.hasMore)); }
      }
    } catch (cause) {
      if (id === requestId.current && !catalogHasResults && !wasAborted(cause)) {
        setError(`${provider === 'tab4u' ? 'Tab4U' : 'Ultimate Guitar'} search is unavailable right now.`);
      }
    } finally {
      if (id === requestId.current) { setIsLoading(false); setIsSearchingLive(false); }
    }
  };

  useEffect(() => { const id = ++requestId.current; requestAbort.current?.abort(); paginationAbort.current?.abort(); paginationAbort.current = undefined; setIsSearchingLive(false); setIsLoadingMore(false); setNextToken(undefined); setUgHasMore(false); const timer = window.setTimeout(() => void search(query, id), 280); return () => window.clearTimeout(timer); }, [query]);
  useEffect(() => () => { requestAbort.current?.abort(); paginationAbort.current?.abort(); }, []);
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.isContentEditable)) return;
      event.preventDefault();
      (document.getElementById('header-song-search') ?? document.getElementById('song-search'))?.focus();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, []);

  const changeQuery = (value: string) => {
    ++requestId.current; requestAbort.current?.abort(); paginationAbort.current?.abort(); onQueryChange(value);
  };

  const loadMore = async () => {
    if ((!nextToken && !ugHasMore) || paginationAbort.current) return;
    const id = requestId.current, controller = new AbortController(); paginationAbort.current = controller;
    const nextCatalogPage = catalogPage.current + 1, nextUgPage = ugPage.current + 1;
    setIsLoadingMore(true); setError(undefined);
    const catalogRequest = nextToken ? api.search(query, nextCatalogPage, nextToken, controller.signal) : undefined;
    const ugRequest = ugHasMore ? api.searchUg(query, nextUgPage, controller.signal) : undefined;
    try {
      const [catalog, ug] = await Promise.allSettled([catalogRequest, ugRequest]);
      if (id !== requestId.current) return;
      let succeeded = false;
      const catalogResponse = catalog.status === 'fulfilled' ? catalog.value : undefined, ugResponse = ug.status === 'fulfilled' ? ug.value : undefined;
      if (catalogResponse) { succeeded = true; catalogPage.current = nextCatalogPage; setResults(current => mergeUniqueSongs(current, catalogResponse.results ?? [])); setNextToken(catalogResponse.next_token); }
      if (ugResponse) { succeeded = true; ugPage.current = nextUgPage; setResults(current => mergeUniqueSongs(current, ugResponse.results ?? [])); setUgHasMore(Boolean(ugResponse.hasMore)); }
      if (!succeeded) { const failure = catalog.status === 'rejected' ? catalog.reason : ug.status === 'rejected' ? ug.reason : undefined; if (!wasAborted(failure)) setError(errorMessage(failure, 'Could not load more songs.')); }
    } finally {
      if (paginationAbort.current === controller) paginationAbort.current = undefined;
      if (id === requestId.current) setIsLoadingMore(false);
    }
  };

  const groupedResults = groupSongResults(results);
  const songList = useSongListView(groupedResults.map(group => group.primary), query, 'Relevance', { searchable: false });
  const visibleGroups = songList.songs.map(song => groupedResults.find(group => group.primary === song)!);
  const artists = matchingArtists(results, query);

  const suggestionSeeds = useMemo(
    () =>
      mergeUniqueSongs(
        history.filter(item => item.status !== 'draft'),
        librarySongs.filter(item => item.status !== 'draft'),
      ).slice(0, 3),
    [history, librarySongs],
  );
  const suggestionSeedKey = suggestionSeeds.map(songIdentity).join('|');
  // Cache key from local history only: it is known on first render, unlike the
  // library, so the cached list matches immediately and never swaps in.
  // The discovery preference changes the blend, so it is part of the key.
  const historySeedKey = `${recommendationDiscovery}#${history.filter(item => item.status !== 'draft').slice(0, 3).map(songIdentity).join('|')}`;
  const suggestionSeedsRef = useRef<Song[]>(suggestionSeeds);
  suggestionSeedsRef.current = suggestionSeeds;
  const hasQuery = Boolean(query.trim());
  const hasSelectedPlaylist = Boolean(selectedPlaylistId);

  useEffect(() => {
    if (isDemo || !recommendationsReady || hasQuery || hasSelectedPlaylist || typeof api.catalogPlaylists !== 'function') return;
    const controller = new AbortController();
    loadRecommendationPool(suggestionSeedsRef.current, controller.signal)
      .then(result => {
        if (!controller.signal.aborted) { setSuggestionPool(result); setSettledPoolKey(suggestionSeedKey); }
      })
      .catch(() => { if (!controller.signal.aborted) setSettledPoolKey(suggestionSeedKey); });
    return () => controller.abort();
  }, [suggestionSeedKey, hasQuery, hasSelectedPlaylist, recommendationsReady]);
  const activeHome = homeVisible && !hasQuery && !hasSelectedPlaylist;
  useEffect(() => {
    if (!activeHome) return;
    const timer = window.setTimeout(() => setTimedOutVisit(homeVisit), 5000);
    return () => window.clearTimeout(timer);
  }, [activeHome, homeVisit]);

  const showSongs = showHomeSongSection(query, results.length, isLoading || isSearchingLive, Boolean(error));
  const liveSuggestedSongs = useMemo(
    () =>
      buildHomeSuggestions({
        history,
        librarySongs,
        playlists,
        libraryItems,
        discovery: recommendationDiscovery,
        pool: suggestionPool,
      }),
    [history, librarySongs, playlists, libraryItems, recommendationDiscovery, suggestionPool],
  );
  const poolReady = isDemo || typeof api.catalogPlaylists !== 'function' || settledPoolKey === suggestionSeedKey;
  const inputsReady = recommendationsReady && poolReady;
  const ready = inputsReady || timedOutVisit === homeVisit;
  // Commit the snapshot before painting, including when an explicit navigation
  // starts a new visit. A hidden or searching home cannot replace its snapshot.
  const nextSnapshot = activeHome
    ? selectHomeSuggestionSnapshot(suggestionSnapshot, homeVisit, cachedSuggestions, historySeedKey, liveSuggestedSongs, ready)
    : suggestionSnapshot;
  if (nextSnapshot !== suggestionSnapshot) setSuggestionSnapshot(nextSnapshot);
  const suggestedSongs = nextSnapshot?.visit === homeVisit ? nextSnapshot.songs : [];
  useEffect(() => {
    if (!isDemo && inputsReady && suggestionPool.songs.length > 0) saveCachedHomeSuggestions(historySeedKey, liveSuggestedSongs);
  }, [historySeedKey, liveSuggestedSongs, suggestionPool, inputsReady]);
  const showSuggestedSkeletons = activeHome && showHomeLoadingSkeletons(!ready, suggestedSongs.length);
  const suggestedSlotCount = useHomeLayoutReservation(homeVisit, showSuggestedSkeletons, 8, suggestedSongs.length);
  const topGroup = visibleGroups[0];
  const matchingGroups = visibleGroups.slice(1);
  return <div className="search-screen home-stage stage-shell">
    <div className="home-dusk-glow" aria-hidden="true" />
    <div className="song-page-body">
    <div hidden={Boolean(selectedPlaylistId)}>
    {!query.trim() && <div className="page-title home-heading"><h1>Find a song and play.</h1></div>}
    <SearchField className="search mobile-song-search" id="song-search" label="Search songs" placeholder="Song, artist, or band" value={query} onChange={changeQuery} clearLabel="Clear search" recent />
    {!query.trim() && (showSuggestedSkeletons || suggestedSongs.length > 0) && <section className="home-song-list" aria-labelledby="suggested-home-title" aria-busy={showSuggestedSkeletons || undefined}>
      <div className="section-head"><h2 id="suggested-home-title">Suggested</h2></div>
      {showSuggestedSkeletons && <span className="home-loading-status" role="status">Loading suggestions…</span>}
      <div className="song-list">
        {Array.from({ length: suggestedSlotCount }, (_, index) => {
          const song = suggestedSongs[index];
          return <div className="home-song-slot" key={index}>
            {song ? <HomeSongRow key={songIdentity(song)} song={song} openSong={item => openSong(item, suggestedSongs, 'Suggested')} openArtist={openArtist} addToQueue={addToQueue} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} />
              : showSuggestedSkeletons ? <SuggestedSkeletonRow /> : <div className="home-layout-spacer" aria-hidden="true" />}
          </div>;
        })}
      </div>
    </section>}
    {showSongs && <><div className="section-head"><h2>{query ? 'Results' : 'Start playing'}</h2>{(isLoading || isSearchingLive) && <i role="status">{isLoading ? 'Loading…' : 'Searching more…'}</i>}</div>
    {error && <ErrorMessage message={error} onRetry={() => void search(query)} />}
    {artists.length > 0 && <section className="artist-results" aria-labelledby="artist-results-title"><h3 id="artist-results-title">Artists</h3><div>{artists.map(artist => <button type="button" className="artist-result-card" key={artist} onClick={() => openArtist(artist)}><ArtistCover artist={artist} className="artist-result-avatar" /><strong>{artist}</strong><small>View artist</small></button>)}</div></section>}
    {songList.controls}
    {query.trim() && topGroup ? <div className="search-results-layout">
      <TopResultCard group={topGroup} openSong={openSong} openArtist={openArtist} />
      {matchingGroups.length > 0 && <section aria-labelledby="matching-songs-title"><div className="matching-songs-head"><h2 id="matching-songs-title">Matching songs</h2><small>{matchingGroups.length} {matchingGroups.length === 1 ? 'result' : 'results'}</small></div>
      <div className="song-list tactile-card" aria-busy={isLoading}>{matchingGroups.map(group => <SearchSongCard key={songGroupKey(group.primary)} group={group} openSong={openSong} openArtist={openArtist} addToQueue={addToQueue} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} />)}</div></section>}
    </div> : <div className="song-list tactile-card" aria-busy={isLoading}>{visibleGroups.map(group => <SearchSongCard key={songGroupKey(group.primary)} group={group} openSong={openSong} openArtist={openArtist} addToQueue={addToQueue} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} />)}</div>}
    {!isLoading && !isSearchingLive && !error && query.trim() && results.length === 0 && <p className="empty-search">No songs found. Try another search.</p>}
    {!isLoading && results.length > 0 && visibleGroups.length === 0 && <p className="empty-search">No songs match the current filters.</p>}
    {query.trim() && <a className="ultimate-guitar-search" href={ultimateGuitarSearchUrl(query)} target="_blank" rel="noopener noreferrer">Search “{query.trim()}” on Ultimate Guitar <span aria-hidden="true">↗</span></a>}
    <InfiniteScrollTrigger hasMore={Boolean((nextToken || ugHasMore) && !error)} isLoading={isLoadingMore} onLoad={() => void loadMore()}/>
    </>}
    </div>
    {(!query.trim() || selectedPlaylistId) && <CatalogPlaylists homeVisit={homeVisit} selectedPlaylistId={selectedPlaylistId} openPlaylist={openPlaylist} closePlaylist={closePlaylist} openSong={openSong} openArtist={openArtist} addToQueue={addToQueue} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError}/>}
    </div>
  </div>;
}

function HomeSongRow({ song, openSong, openArtist, addToQueue, playlists, refreshLibrary, onError }: { song: Song; openSong: (song: Song) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void }) {
  return <SwipeableSongRow className="library-song" onSwipeQueue={() => addToQueue(song)}><SongCard song={song} openSong={() => openSong(song)} openArtist={openArtist}/><SongActionsMenu song={song} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue} className="playlist-song-menu"/></SwipeableSongRow>;
}

function TopResultCard({ group, openSong, openArtist }: { group: SongResultGroup; openSong: (song: Song) => void; openArtist: (artist: string) => void }) {
  const song = group.primary;
  const chords = [...new Set(Object.keys(song.chord_shapes ?? {}).map(name => displayChordName(name)).filter(Boolean))].slice(0, 6);
  return <article className="top-result-card">
    <div className="top-result-head"><SongCover id={song.id} title={song.title} artist={song.artist} album={song.album} url={song.album_cover_url} /><div><h2>{song.title}</h2><p><button type="button" className="song-card-artist" onClick={() => openArtist(song.artist)}>{song.artist}</button></p></div></div>
    <div className="top-result-badges">{song.tonality && <span className="meta-badge">{song.tonality}</span>}{song.capo != null && <span className="meta-badge">Capo {song.capo}</span>}</div>
    {chords.length > 0 && <div className="top-result-chords">{chords.map(name => <button type="button" key={name} onClick={() => openSong(song)}>{name}</button>)}</div>}
    <button type="button" className="top-result-open" onClick={() => openSong(song)}>Open song</button>
  </article>;
}

export function SearchSongCard({ group, openSong, openArtist, addToQueue, playlists, refreshLibrary, onError }: { group: SongResultGroup; openSong: (song: Song) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void }) {
  const song = group.primary;
  const source = song.search_source === 'ultimate-guitar' ? 'Ultimate Guitar' : song.search_source === 'tab4u' ? 'Tab4U' : undefined;
  const otherVersions = group.variants.slice(1);
  return <SwipeableSongRow className={`song-result${otherVersions.length > 0 ? ' has-versions' : ''}`} onSwipeQueue={() => addToQueue(song)}>
    <SongCard song={song} openSong={() => openSong(song)} openArtist={openArtist}/>
    <SongActionsMenu song={song} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue} otherVersions={otherVersions} openVersion={openSong}>{close => <>{source && <strong>Source: {source}</strong>}<button type="button" className="song-action-artist" onClick={() => { close(); openArtist(song.artist); }}>View artist</button></>}</SongActionsMenu>
  </SwipeableSongRow>;
}
