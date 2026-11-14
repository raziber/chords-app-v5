import { SearchField, ErrorMessage, SectionHead } from '../../components/SharedUI';
import { SongResult } from '../../components/SongResult';
import { useEffect, useRef, useState } from 'react';
import { api } from '../../lib/api';
import { CatalogPlaylists } from './CatalogPlaylists';
import { InfiniteScrollTrigger } from '../../components/InfiniteScrollTrigger';
import { loadSearchHistory, recordSearch, saveSearchHistory } from '../../lib/search/searchHistory';
import { mergeUniqueSongs } from '../../lib/songs/songIdentity';
import { groupSongResults, songGroupKey, type SongResultGroup } from '../../lib/songs/songGroups';
import { SongActionsMenu } from '../../components/SongActionsMenu';
import { useSongListView } from '../../components/song-list/songListView';
import type { Playlist, Song } from '../../lib/types';
import '../../styles/search-library.css';

type CatalogResponse = { results?: Song[]; next_token?: string };
type UgResponse = { results?: Song[]; hasMore?: boolean };
export type { SongResultGroup };
export type LiveSearchProvider = 'ultimate-guitar' | 'tab4u';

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

export function SearchScreen({ query, onQueryChange, openSong, openArtist, addToQueue, playlists, refreshLibrary, onError, selectedPlaylistId, openPlaylist, closePlaylist }: { query: string; onQueryChange: (value: string) => void; openSong: (song: Song) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void; selectedPlaylistId?: string; openPlaylist: (id: string) => void; closePlaylist: () => void }) {
  const [results, setResults] = useState<Song[]>([]);
  const [nextToken, setNextToken] = useState<string>(), [ugHasMore, setUgHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false), [isSearchingLive, setIsSearchingLive] = useState(false), [isLoadingMore, setIsLoadingMore] = useState(false), [error, setError] = useState<string>();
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

  const showSongs = showHomeSongSection(query, results.length, isLoading || isSearchingLive, Boolean(error));
  return <div className="search-screen home-stage stage-shell">
    <div className="song-page-body">
    <div hidden={Boolean(selectedPlaylistId)}>
    <SearchField className="search mobile-song-search" id="song-search" label="Search songs" placeholder="Song, artist, or band" value={query} onChange={changeQuery} clearLabel="Clear search" recent />
    {showSongs && <><SectionHead title={query ? 'Results' : 'Start playing'} status={isLoading ? 'Loading…' : isSearchingLive ? 'Searching more…' : undefined} />
    {error && <ErrorMessage message={error} onRetry={() => void search(query)} />}
    {artists.length > 0 && <section className="artist-results" aria-labelledby="artist-results-title"><h3 id="artist-results-title">Artists</h3><div>{artists.map(artist => <button type="button" className="artist-result-card" key={artist} onClick={() => openArtist(artist)}><span aria-hidden="true">♪</span><strong>{artist}</strong><small>View artist</small></button>)}</div></section>}
    {songList.controls}
    <div className="song-list" aria-busy={isLoading}>{visibleGroups.map(group => <SearchSongCard key={songGroupKey(group.primary)} group={group} openSong={openSong} openArtist={openArtist} addToQueue={addToQueue} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} />)}</div>
    {!isLoading && !isSearchingLive && !error && query.trim() && results.length === 0 && <p className="empty-search">No songs found. Try another search.</p>}
    {!isLoading && results.length > 0 && visibleGroups.length === 0 && <p className="empty-search">No songs match the current filters.</p>}
    {query.trim() && <a className="ultimate-guitar-search" href={ultimateGuitarSearchUrl(query)} target="_blank" rel="noopener noreferrer">Search “{query.trim()}” on Ultimate Guitar <span aria-hidden="true">↗</span></a>}
    <InfiniteScrollTrigger hasMore={Boolean((nextToken || ugHasMore) && !error)} isLoading={isLoadingMore} onLoad={() => void loadMore()}/>
    </>}
    </div>
    {(!query.trim() || selectedPlaylistId) && <CatalogPlaylists selectedPlaylistId={selectedPlaylistId} openPlaylist={openPlaylist} closePlaylist={closePlaylist} openSong={openSong} openArtist={openArtist} addToQueue={addToQueue} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError}/>}
    </div>
  </div>;
}

export function SearchSongCard({ group, openSong, openArtist, addToQueue, playlists, refreshLibrary, onError }: { group: SongResultGroup; openSong: (song: Song) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void }) {
  const song = group.primary;
  const source = song.search_source === 'ultimate-guitar' ? 'Ultimate Guitar' : song.search_source === 'tab4u' ? 'Tab4U' : undefined;
  const otherVersions = group.variants.slice(1);
  return <SongResult className={`song-result${otherVersions.length > 0 ? ' has-versions' : ''}`} song={song} openSong={() => openSong(song)} openArtist={openArtist} menu={<SongActionsMenu song={song} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue} otherVersions={otherVersions} openVersion={openSong}>{close => <>{source && <strong>Source: {source}</strong>}<button type="button" className="song-action-artist" onClick={() => { close(); openArtist(song.artist); }}>View artist</button></>}</SongActionsMenu>} />;
}
