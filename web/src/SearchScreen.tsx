import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { CatalogPlaylists } from './CatalogPlaylists';
import { loadSearchHistory, recordSearch, removeSearch, saveSearchHistory } from './searchHistory';
import { SongActionsMenu } from './SongActionsMenu';
import { SongCover } from './SongCover';
import type { Playlist, Song } from './types';
import './search-library.css';

type CatalogResponse = { results?: Song[]; next_token?: string };
type UgResponse = { results?: Song[]; hasMore?: boolean };
export type SongResultGroup = { primary: Song; variants: Song[] };
export type LiveSearchProvider = 'ultimate-guitar' | 'tab4u';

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

export function liveSearchProvider(query: string): LiveSearchProvider {
  return /[\u0590-\u05ff]/.test(query) ? 'tab4u' : 'ultimate-guitar';
}

export function ultimateGuitarSearchUrl(query: string): string {
  return `https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(query.trim())}`;
}

export function normalizedSourceUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    const supported = url.hostname === 'www.tab4u.com' || url.hostname === 'ultimate-guitar.com' || url.hostname.endsWith('.ultimate-guitar.com');
    if (!supported) return undefined;
    url.hash = '';
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
    return url.href;
  } catch { return undefined; }
}

export function mergeUniqueSongs(current: Song[], incoming: Song[]): Song[] {
  const identity = (song: Song) => normalizedSourceUrl(song.source_url) ?? `id:${song.id}`;
  const known = new Set(current.map(identity));
  return [...current, ...incoming.filter(song => {
    const key = identity(song);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  })];
}

const errorMessage = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback;
const wasAborted = (cause: unknown) => cause instanceof DOMException && cause.name === 'AbortError';

export function liveSearchFailureMessage(catalogSucceeded: boolean): string {
  return catalogSucceeded ? 'Ultimate Guitar search is unavailable right now. Try the direct UG link below.' : 'Search is unavailable right now. Try the direct UG link below.';
}

export function SearchScreen({ openSong, addToQueue, playlists, refreshLibrary, onError, selectedPlaylistId, openPlaylist, closePlaylist }: { openSong: (song: Song) => void; addToQueue: (song: Song) => void; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void; selectedPlaylistId?: string; openPlaylist: (id: string) => void; closePlaylist: () => void }) {
  const [query, setQuery] = useState(''), [results, setResults] = useState<Song[]>([]);
  const [recentSearches, setRecentSearches] = useState(loadSearchHistory);
  const [nextToken, setNextToken] = useState<string>(), [ugHasMore, setUgHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false), [isSearchingLive, setIsSearchingLive] = useState(false), [isLoadingMore, setIsLoadingMore] = useState(false), [error, setError] = useState<string>();
  const requestId = useRef(0), catalogPage = useRef(1), ugPage = useRef(1);
  const requestAbort = useRef<AbortController>(), paginationAbort = useRef<AbortController>();

  const search = async (term: string, id = ++requestId.current) => {
    requestAbort.current?.abort(); paginationAbort.current?.abort();
    const controller = new AbortController(); requestAbort.current = controller;
    catalogPage.current = 1; ugPage.current = 1; setIsLoading(true); setIsSearchingLive(false); setIsLoadingMore(false); setError(undefined); setNextToken(undefined); setUgHasMore(false);
    let catalogSucceeded = false;
    let catalogHasResults = false;
    const provider = term.trim() ? liveSearchProvider(term) : undefined;
    if (provider && id === requestId.current) setRecentSearches(current => recordSearch(current, term));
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

  useEffect(() => { const id = ++requestId.current; const timer = window.setTimeout(() => void search(query, id), 280); return () => window.clearTimeout(timer); }, [query]);
  useEffect(() => saveSearchHistory(recentSearches), [recentSearches]);
  useEffect(() => () => { requestAbort.current?.abort(); paginationAbort.current?.abort(); }, []);

  const changeQuery = (value: string) => {
    ++requestId.current; requestAbort.current?.abort(); paginationAbort.current?.abort(); setIsSearchingLive(false); setIsLoadingMore(false); setNextToken(undefined); setUgHasMore(false); setQuery(value);
  };

  const loadMore = async () => {
    if ((!nextToken && !ugHasMore) || isLoadingMore) return;
    const id = requestId.current, controller = new AbortController(); paginationAbort.current = controller;
    const nextCatalogPage = catalogPage.current + 1, nextUgPage = ugPage.current + 1;
    setIsLoadingMore(true); setError(undefined);
    const catalogRequest = nextToken ? api.search(query, nextCatalogPage, nextToken, controller.signal) : undefined;
    const ugRequest = ugHasMore ? api.searchUg(query, nextUgPage, controller.signal) : undefined;
    const [catalog, ug] = await Promise.allSettled([catalogRequest, ugRequest]);
    if (id !== requestId.current) return;
    let succeeded = false;
    const catalogResponse = catalog.status === 'fulfilled' ? catalog.value : undefined, ugResponse = ug.status === 'fulfilled' ? ug.value : undefined;
    if (catalogResponse) { succeeded = true; catalogPage.current = nextCatalogPage; setResults(current => mergeUniqueSongs(current, catalogResponse.results ?? [])); setNextToken(catalogResponse.next_token); }
    if (ugResponse) { succeeded = true; ugPage.current = nextUgPage; setResults(current => mergeUniqueSongs(current, ugResponse.results ?? [])); setUgHasMore(Boolean(ugResponse.hasMore)); }
    if (!succeeded) { const failure = catalog.status === 'rejected' ? catalog.reason : ug.status === 'rejected' ? ug.reason : undefined; if (!wasAborted(failure)) setError(errorMessage(failure, 'Could not load more songs.')); }
    if (id === requestId.current) setIsLoadingMore(false);
  };

  const groupedResults = groupSongResults(results);

  if (selectedPlaylistId) return <CatalogPlaylists selectedPlaylistId={selectedPlaylistId} openPlaylist={openPlaylist} closePlaylist={closePlaylist} openSong={openSong} addToQueue={addToQueue} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError}/>;

  return <div className="search-screen">
    <div className="hero"><p>PLAY WHAT YOU LOVE</p><h1>Find the next<br />song in your hands.</h1></div>
    <label className="search" htmlFor="song-search"><span aria-hidden="true">⌕</span><input id="song-search" autoFocus value={query} onChange={event => changeQuery(event.target.value)} placeholder="Song, artist, or band" />{query && <button type="button" aria-label="Clear search" onClick={() => changeQuery('')}>×</button>}</label>
    {!query.trim() && recentSearches.length > 0 && <section className="search-history" aria-labelledby="search-history-title"><div><h2 id="search-history-title">Recent searches</h2><button type="button" onClick={() => setRecentSearches([])}>Clear all</button></div><ul>{recentSearches.map(term => <li key={term}><button type="button" onClick={() => changeQuery(term)}>{term}</button><button type="button" aria-label={`Remove ${term} from search history`} onClick={() => setRecentSearches(current => removeSearch(current, term))}>×</button></li>)}</ul></section>}
    <div className="section-head"><h2>{query ? 'Results' : 'Start playing'}</h2>{(isLoading || isSearchingLive) && <i role="status">{isLoading ? 'Loading…' : 'Searching more…'}</i>}</div>
    {error && <div className="screen-error" role="alert"><span>{error}</span><button type="button" onClick={() => void search(query)}>Retry</button></div>}
    <div className="song-list" aria-busy={isLoading}>{groupedResults.map(group => <SearchSongCard key={songGroupKey(group.primary)} group={group} openSong={openSong} addToQueue={addToQueue} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} />)}</div>
    {!isLoading && !isSearchingLive && !error && results.length === 0 && <p className="empty-search">No songs found. Try another search.</p>}
    {query.trim() && <a className="ultimate-guitar-search" href={ultimateGuitarSearchUrl(query)} target="_blank" rel="noopener noreferrer">Search “{query.trim()}” on Ultimate Guitar <span aria-hidden="true">↗</span></a>}
    {(nextToken || ugHasMore) && <button type="button" className="more" disabled={isLoadingMore} onClick={() => void loadMore()}>{isLoadingMore ? 'Loading…' : 'Show more'}</button>}
    {!query.trim() && <CatalogPlaylists openPlaylist={openPlaylist} closePlaylist={closePlaylist} openSong={openSong} addToQueue={addToQueue} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError}/>}
  </div>;
}

function SearchSongCard({ group, openSong, addToQueue, playlists, refreshLibrary, onError }: { group: SongResultGroup; openSong: (song: Song) => void; addToQueue: (song: Song) => void; playlists: Playlist[]; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void }) {
  const song = group.primary;
  const source = song.search_source === 'ultimate-guitar' ? 'Ultimate Guitar' : song.search_source === 'tab4u' ? 'Tab4U' : undefined;
  const otherVersions = group.variants.slice(1);
  return <div className={`song-result${otherVersions.length > 0 ? ' has-versions' : ''}`}>
    <button type="button" className="song-card" onClick={() => openSong(song)}><SongCover title={song.title} url={song.album_cover_url} /><span><strong>{song.title}</strong><small>{[song.artist, song.tonality, song.type].filter(Boolean).join(' · ')}</small>{source && <small className="song-source">Source: {source}</small>}</span></button>
    <SongActionsMenu song={song} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue} otherVersions={otherVersions} openVersion={openSong}/>
  </div>;
}
