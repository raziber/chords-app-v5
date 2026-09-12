import { useEffect, useRef, useState } from 'react';
import { api } from './api';
import type { Song } from './types';
import './search-library.css';

type SearchResponse = { results?: Song[]; next_token?: string };

export function mergeUniqueSongs(current: Song[], incoming: Song[]): Song[] {
  const known = new Set(current.map((song) => song.id));
  return [...current, ...incoming.filter((song) => {
    if (known.has(song.id)) return false;
    known.add(song.id);
    return true;
  })];
}

export function SearchScreen({ openSong }: { openSong: (song: Song) => void }) {
  const [query, setQuery] = useState('');
  const [results, setResults] = useState<Song[]>([]);
  const [nextToken, setNextToken] = useState<string>();
  const [isLoading, setIsLoading] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [error, setError] = useState<string>();
  const requestId = useRef(0);
  const page = useRef(1);

  const search = async (term: string, id = ++requestId.current) => {
    page.current = 1;
    setIsLoading(true);
    setError(undefined);
    try {
      const response: SearchResponse = await api.search(term, 1);
      if (id !== requestId.current) return;
      setResults(mergeUniqueSongs([], response.results ?? []));
      setNextToken(response.next_token);
    } catch (cause) {
      if (id === requestId.current) {
        setError(cause instanceof Error ? cause.message : 'Could not search songs.');
      }
    } finally {
      if (id === requestId.current) setIsLoading(false);
    }
  };

  useEffect(() => {
    const id = ++requestId.current;
    const timer = window.setTimeout(() => void search(query, id), 280);
    return () => window.clearTimeout(timer);
  }, [query]);

  const changeQuery = (value: string) => {
    // Invalidate an in-flight result before React schedules the debounce effect.
    ++requestId.current;
    setQuery(value);
  };

  const loadMore = async () => {
    if (!nextToken || isLoadingMore) return;
    const id = requestId.current;
    const nextPage = page.current + 1;
    setIsLoadingMore(true);
    setError(undefined);
    try {
      const response: SearchResponse = await api.search(query, nextPage, nextToken);
      if (id !== requestId.current) return;
      page.current = nextPage;
      setResults((current) => mergeUniqueSongs(current, response.results ?? []));
      setNextToken(response.next_token);
    } catch (cause) {
      if (id === requestId.current) {
        setError(cause instanceof Error ? cause.message : 'Could not load more songs.');
      }
    } finally {
      if (id === requestId.current) setIsLoadingMore(false);
    }
  };

  return (
    <div className="search-screen">
      <div className="hero">
        <p>PLAY WHAT YOU LOVE</p>
        <h1>Find the next<br />song in your hands.</h1>
      </div>
      <label className="search" htmlFor="song-search">
        <span aria-hidden="true">⌕</span>
        <input id="song-search" autoFocus value={query} onChange={(event) => changeQuery(event.target.value)} placeholder="Song, artist, or band" />
        {query && <button type="button" aria-label="Clear search" onClick={() => changeQuery('')}>×</button>}
      </label>
      <div className="section-head">
        <h2>{query ? 'Results' : 'Start playing'}</h2>
        {isLoading && <i role="status">Loading…</i>}
      </div>
      {error && <div className="screen-error" role="alert"><span>{error}</span><button type="button" onClick={() => void search(query)}>Retry</button></div>}
      <div className="song-list" aria-busy={isLoading}>
        {results.map((song) => <SearchSongCard key={song.id} song={song} openSong={openSong} />)}
      </div>
      {!isLoading && !error && results.length === 0 && <p className="empty-search">No songs found. Try a title, artist, or band.</p>}
      {nextToken && <button type="button" className="more" disabled={isLoadingMore} onClick={() => void loadMore()}>{isLoadingMore ? 'Loading…' : 'Show more'}</button>}
    </div>
  );
}

function SearchSongCard({ song, openSong }: { song: Song; openSong: (song: Song) => void }) {
  return <button type="button" className="song-card" onClick={() => openSong(song)}><div className="cover">{song.title.slice(0, 1)}</div><span><strong>{song.title}</strong><small>{[song.artist, song.tonality, song.type].filter(Boolean).join(' · ')}</small></span><em aria-hidden="true">›</em></button>;
}
