import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import { SongCover } from './SongCover';
import type { Song, Tab4uResult } from './types';
import './search-library.css';

type CatalogResponse = { results?: Song[]; next_token?: string };
type UgResponse = { results?: Song[]; hasMore?: boolean };

export function ultimateGuitarSearchUrl(query: string): string {
  return `https://www.ultimate-guitar.com/search.php?search_type=title&value=${encodeURIComponent(query.trim())}`;
}

export function normalizedUgSourceUrl(value?: string): string | undefined {
  if (!value) return undefined;
  try {
    const url = new URL(value);
    if (url.hostname !== 'ultimate-guitar.com' && !url.hostname.endsWith('.ultimate-guitar.com')) return undefined;
    url.hash = '';
    if (url.pathname.length > 1) url.pathname = url.pathname.replace(/\/+$/, '');
    return url.href;
  } catch {
    return undefined;
  }
}

export function mergeUniqueSongs(current: Song[], incoming: Song[]): Song[] {
  const identity = (song: Song) => normalizedUgSourceUrl(song.source_url) ?? `id:${song.id}`;
  const known = new Set(current.map(identity));
  return [...current, ...incoming.filter((song) => {
    const key = identity(song);
    if (known.has(key)) return false;
    known.add(key);
    return true;
  })];
}

const errorMessage = (cause: unknown, fallback: string) => cause instanceof Error ? cause.message : fallback;
const wasAborted = (cause: unknown) => cause instanceof DOMException && cause.name === 'AbortError';

export function liveSearchFailureMessage(catalogSucceeded: boolean): string {
  return catalogSucceeded
    ? 'Ultimate Guitar search is unavailable right now. Try the direct UG link below.'
    : 'Search is unavailable right now. Try the direct UG link below.';
}

export function SearchScreen({ openSong }: { openSong: (song: Song) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Song[]>([]);
  const [nextToken, setNextToken] = useState<string>();
  const [ugHasMore, setUgHasMore] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string>();
  const [tab4uResults, setTab4uResults] = useState<Tab4uResult[]>();
  const [tab4uLoading, setTab4uLoading] = useState(false);
  const [tab4uError, setTab4uError] = useState<string>();
  const [tab4uOpeningId, setTab4uOpeningId] = useState<string>();
  const requestId = useRef(0);
  const catalogPage = useRef(1);
  const ugPage = useRef(1);
  const requestAbort = useRef<AbortController>();
  const paginationAbort = useRef<AbortController>();
  const tab4uAbort = useRef<AbortController>();

  const search = async (term: string, id = ++requestId.current) => {
    requestAbort.current?.abort();
    paginationAbort.current?.abort();
    const controller = new AbortController();
    requestAbort.current = controller;
    catalogPage.current = 1;
    ugPage.current = 1;
    setIsLoading(true);
    setIsLoadingMore(false);
    setError(undefined);
    setNextToken(undefined);
    setUgHasMore(false);
    let catalogSucceeded = false;
    try {
      const catalog: CatalogResponse = await api.search(term, 1, undefined, controller.signal);
      if (id !== requestId.current) return;
      catalogSucceeded = true;
      setResults(mergeUniqueSongs([], catalog.results ?? []));
      setNextToken(catalog.next_token);
    } catch (cause) {
      if (id !== requestId.current || wasAborted(cause)) return;
    }

    if (!catalogSucceeded) setResults([]);
    if (!term.trim()) {
      if (id === requestId.current) setIsLoading(false);
      return;
    }
    try {
      const ug: UgResponse = await api.searchUg(term, 1, controller.signal);
      if (id !== requestId.current) return;
      setResults((current) => mergeUniqueSongs(current, ug.results ?? []));
      setUgHasMore(Boolean(ug.hasMore));
      if (!catalogSucceeded && (ug.results?.length ?? 0) === 0) setError('Could not search songs.');
    } catch (cause) {
      if (id !== requestId.current || wasAborted(cause)) return;
      setError(liveSearchFailureMessage(catalogSucceeded));
    } finally {
      if (id === requestId.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    const id = ++requestId.current;
    const timer = window.setTimeout(() => void search(query, id), 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  useEffect(() => () => { requestAbort.current?.abort(); paginationAbort.current?.abort(); tab4uAbort.current?.abort(); }, []);

  const changeQuery = (value: string) => {
    ++requestId.current;
    requestAbort.current?.abort();
    paginationAbort.current?.abort();
    tab4uAbort.current?.abort();
    setIsLoadingMore(false);
    setNextToken(undefined);
    setUgHasMore(false);
    setTab4uResults(undefined);
    setTab4uError(undefined);
    setTab4uLoading(false);
    setTab4uOpeningId(undefined);
    setQuery(value);
  };

  const searchTab4u = async () => {
    const term = query.trim();
    if (!term || tab4uLoading) return;
    tab4uAbort.current?.abort();
    const controller = new AbortController();
    tab4uAbort.current = controller;
    setTab4uLoading(true);
    setTab4uError(undefined);
    try {
      const response = await api.searchTab4u(term, controller.signal);
      setTab4uResults(response.results);
    } catch (cause) {
      if (!wasAborted(cause)) setTab4uError(errorMessage(cause, 'Could not search Tab4U.'));
    } finally {
      if (!controller.signal.aborted) setTab4uLoading(false);
    }
  };

  const openTab4uSong = async (result: Tab4uResult) => {
    if (tab4uOpeningId) return;
    setTab4uOpeningId(result.id);
    setTab4uError(undefined);
    try {
      openSong(await api.songFromTab4u(result.source_url));
    } catch (cause) {
      setTab4uError(errorMessage(cause, 'Could not parse this Tab4U song.'));
    } finally {
      setTab4uOpeningId(undefined);
    }
  };

  const loadMore = async () => {
    if ((!nextToken && !ugHasMore) || isLoadingMore) return;
    const id = requestId.current;
    const controller = new AbortController();
    paginationAbort.current = controller;
    const nextCatalogPage = catalogPage.current + 1;
    const nextUgPage = ugPage.current + 1;
    setIsLoadingMore(true);
    setError(undefined);
    const catalogRequest = nextToken ? api.search(query, nextCatalogPage, nextToken, controller.signal) : undefined;
    const ugRequest = ugHasMore ? api.searchUg(query, nextUgPage, controller.signal) : undefined;
    const [catalog, ug] = await Promise.allSettled([catalogRequest, ugRequest]);
    if (id !== requestId.current) return;
    let succeeded = false;
    const catalogResponse = catalog.status === 'fulfilled' ? catalog.value : undefined;
    const ugResponse = ug.status === 'fulfilled' ? ug.value : undefined;
    if (catalogResponse) {
      succeeded = true;
      catalogPage.current = nextCatalogPage;
      setResults((current) => mergeUniqueSongs(current, catalogResponse.results ?? []));
      setNextToken(catalogResponse.next_token);
    }
    if (ugResponse) {
      succeeded = true;
      ugPage.current = nextUgPage;
      setResults((current) => mergeUniqueSongs(current, ugResponse.results ?? []));
      setUgHasMore(Boolean(ugResponse.hasMore));
    }
    if (!succeeded) {
      const failure = catalog.status === 'rejected' ? catalog.reason : ug.status === 'rejected' ? ug.reason : undefined;
      if (!wasAborted(failure)) setError(errorMessage(failure, 'Could not load more songs.'));
    }
    if (id === requestId.current) setIsLoadingMore(false);
  };

  return <div className="search-screen">
    <div className="hero"><p>PLAY WHAT YOU LOVE</p><h1>Find the next<br />song in your hands.</h1></div>
    <label className="search" htmlFor="song-search"><span aria-hidden="true">⌕</span><input id="song-search" autoFocus value={query} onChange={(event) => changeQuery(event.target.value)} placeholder="Song, artist, or band" />{query && <button type="button" aria-label="Clear search" onClick={() => changeQuery('')}>×</button>}</label>
    <div className="section-head"><h2>{query ? 'Results' : 'Start playing'}</h2>{isLoading && <i role="status">Loading…</i>}</div>
    {error && <div className="screen-error" role="alert"><span>{error}</span><button type="button" onClick={() => void search(query)}>Retry</button></div>}
    <div className="song-list" aria-busy={isLoading}>{results.map((song) => <SearchSongCard key={song.id} song={song} openSong={openSong} />)}</div>
    {!isLoading && !error && results.length === 0 && <p className="empty-search">No songs found. Try another search or search Ultimate Guitar directly.</p>}
    {query.trim() && <a className="ultimate-guitar-search" href={ultimateGuitarSearchUrl(query)} target="_blank" rel="noopener noreferrer">Search “{query.trim()}” on Ultimate Guitar <span aria-hidden="true">↗</span></a>}
    {query.trim() && <section className="tab4u-experiment" aria-labelledby="tab4u-title">
      <div><span>EXPERIMENT</span><h2 id="tab4u-title">Try Tab4U</h2><p>Fetch matching songs from Tab4U through the AWS backend.</p></div>
      <button type="button" disabled={tab4uLoading} onClick={() => void searchTab4u()}>{tab4uLoading ? 'Searching…' : tab4uResults ? 'Search again' : 'Search Tab4U'}</button>
      {tab4uError && <p className="tab4u-error" role="alert">{tab4uError}</p>}
      {tab4uResults && <div className="tab4u-results" aria-live="polite">
        {tab4uResults.length === 0 ? <p>No Tab4U matches found.</p> : tab4uResults.map((song) => <button type="button" key={song.id} disabled={Boolean(tab4uOpeningId)} onClick={() => void openTab4uSong(song)}><strong>{song.title}</strong><small>{song.artist}</small><em aria-hidden="true">{tab4uOpeningId === song.id ? '…' : '›'}</em></button>)}
      </div>}
    </section>}
    {(nextToken || ugHasMore) && <button type="button" className="more" disabled={isLoadingMore} onClick={() => void loadMore()}>{isLoadingMore ? 'Loading…' : 'Show more'}</button>}
  </div>;
}

function SearchSongCard({ song, openSong }: { song: Song; openSong: (song: Song) => void }) {
  const source = song.search_source === 'ultimate-guitar' ? 'Ultimate Guitar' : undefined;
  return <button type="button" className="song-card" onClick={() => openSong(song)}><SongCover title={song.title} url={song.album_cover_url} /><span><strong>{song.title}</strong><small>{[song.artist, song.tonality, song.type].filter(Boolean).join(' · ')}</small>{source && <small className="song-source">Source: {source}</small>}</span><em aria-hidden="true">›</em></button>;
}
