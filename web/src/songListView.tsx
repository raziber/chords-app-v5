/** Provides reusable temporary sorting and metadata filtering for song collections. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Song } from './types';
import './song-list-view.css';

export type SongSort = 'default' | 'title' | 'artist' | 'key' | 'bpm';
export type SongFilters = { artist: string; key: string; tuning: string };

export const EMPTY_SONG_FILTERS: SongFilters = { artist: '', key: '', tuning: '' };

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const normalized = (value?: string) => value?.trim().replace(/\s+/g, ' ').toLocaleLowerCase() ?? '';

function compareOptional(left: string | number | undefined, right: string | number | undefined): number {
  const leftMissing = left == null || left === '', rightMissing = right == null || right === '';
  if (leftMissing || rightMissing) return Number(leftMissing) - Number(rightMissing);
  return typeof left === 'number' && typeof right === 'number' ? left - right : collator.compare(String(left), String(right));
}

/** Returns a new visible list when controls are active and the original array for the default view. */
export function filterAndSortSongs(songs: Song[], sort: SongSort, filters: SongFilters): Song[] {
  const filtered = songs.filter(song =>
    (!filters.artist || normalized(song.artist) === normalized(filters.artist))
    && (!filters.key || normalized(song.tonality) === normalized(filters.key))
    && (!filters.tuning || normalized(song.tuning) === normalized(filters.tuning)));
  if (sort === 'default') return filtered.length === songs.length ? songs : filtered;
  return [...filtered].sort((left, right) => {
    if (sort === 'title') return compareOptional(left.title, right.title) || compareOptional(left.artist, right.artist);
    if (sort === 'artist') return compareOptional(left.artist, right.artist) || compareOptional(left.title, right.title);
    if (sort === 'key') return compareOptional(left.tonality, right.tonality) || compareOptional(left.title, right.title);
    return compareOptional(left.bpm, right.bpm) || compareOptional(left.title, right.title);
  });
}

function distinctValues(songs: Song[], value: (song: Song) => string | undefined): string[] {
  const values = new Map<string, string>();
  songs.forEach(song => {
    const display = value(song)?.trim();
    const key = normalized(display);
    if (display && !values.has(key)) values.set(key, display);
  });
  return [...values.values()].sort(collator.compare);
}

export function availableSongFilters(songs: Song[]) {
  return {
    artists: distinctValues(songs, song => song.artist),
    keys: distinctValues(songs, song => song.tonality),
    tunings: distinctValues(songs, song => song.tuning),
  };
}

export function SongListControls({ songs, sort, filters, defaultSortLabel, defaultSort = 'default', onSort, onFilters }: { songs: Song[]; sort: SongSort; filters: SongFilters; defaultSortLabel: string; defaultSort?: SongSort; onSort: (sort: SongSort) => void; onFilters: (filters: SongFilters) => void }) {
  if (songs.length < 2) return null;
  const options = availableSongFilters(songs);
  const bpmCount = new Set(songs.flatMap(song => song.bpm == null ? [] : [song.bpm])).size;
  const hasFilters = options.artists.length > 1 || options.keys.length > 1 || options.tunings.length > 1;
  const activeFilters = Boolean(filters.artist || filters.key || filters.tuning);
  const filter = (name: keyof SongFilters, value: string) => onFilters({ ...filters, [name]: value });
  const select = (label: string, name: keyof SongFilters, values: string[]): ReactNode => values.length > 1 && <label><span>{label}</span><select aria-label={`Filter by ${label.toLocaleLowerCase()}`} value={filters[name]} onChange={event => filter(name, event.currentTarget.value)}><option value="">All</option>{values.map(value => <option key={value} value={value}>{value}</option>)}</select></label>;

  const sortOptions: [SongSort, string][] = [['title', 'Title A–Z'], ['artist', 'Artist A–Z'], ['key', 'Key A–Z'], ['bpm', 'BPM low–high']];
  return <section className="song-list-controls" aria-label="Song list controls">
    <label><span>Sort</span><select aria-label="Sort songs" value={sort} onChange={event => onSort(event.currentTarget.value as SongSort)}><option value={defaultSort}>{defaultSortLabel}</option>{sortOptions.filter(([value]) => value !== defaultSort && (value !== 'artist' || options.artists.length > 1) && (value !== 'key' || options.keys.length > 1) && (value !== 'bpm' || bpmCount > 1)).map(([value, label]) => <option key={value} value={value}>{label}</option>)}</select></label>
    {hasFilters && <div className="song-list-filters" aria-label="Filter songs">{select('Artist', 'artist', options.artists)}{select('Key', 'key', options.keys)}{select('Tuning', 'tuning', options.tunings)}{activeFilters && <button type="button" onClick={() => onFilters(EMPTY_SONG_FILTERS)}>Clear filters</button>}</div>}
  </section>;
}

/** Owns temporary controls and resets them when the containing search, playlist, or artist changes. */
export function useSongListView(songs: Song[], resetKey: string, defaultSortLabel: string, defaultSort: SongSort = 'default') {
  const [sort, setSort] = useState<SongSort>(defaultSort);
  const [filters, setFilters] = useState<SongFilters>(EMPTY_SONG_FILTERS);
  useEffect(() => { setSort(defaultSort); setFilters(EMPTY_SONG_FILTERS); }, [resetKey, defaultSort]);
  const visibleSongs = useMemo(() => filterAndSortSongs(songs, sort, filters), [songs, sort, filters]);
  return {
    songs: visibleSongs,
    isDefault: sort === defaultSort && !filters.artist && !filters.key && !filters.tuning,
    isFiltered: Boolean(filters.artist || filters.key || filters.tuning),
    controls: <SongListControls songs={songs} sort={sort} filters={filters} defaultSortLabel={defaultSortLabel} defaultSort={defaultSort} onSort={setSort} onFilters={setFilters}/>,
  };
}
