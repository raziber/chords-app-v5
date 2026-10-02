/** Provides reusable temporary search, sorting, and filtering for song collections. */
import { useEffect, useMemo, useState, type ReactNode } from 'react';
import type { Song, SongSource } from './types';
import './song-list-view.css';

export type SongSort = 'default' | 'title' | 'artist' | 'key' | 'bpm';
export type SongFilters = { search: string; artist: string; key: string; tuning: string; source: string; type: string };

export const EMPTY_SONG_FILTERS: SongFilters = { search: '', artist: '', key: '', tuning: '', source: '', type: '' };

const sourceLabels: Record<SongSource, string> = { catalog: 'Catalog', 'ultimate-guitar': 'Ultimate Guitar', tab4u: 'Tab4U' };
const sourceOrder: SongSource[] = ['catalog', 'ultimate-guitar', 'tab4u'];
const sourcesOf = (song: Song): SongSource[] => song.source_attributions?.length ? song.source_attributions : [song.search_source ?? 'catalog'];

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
    (!filters.search || normalized(`${song.title} ${song.artist}`).includes(normalized(filters.search)))
    && (!filters.artist || normalized(song.artist) === normalized(filters.artist))
    && (!filters.key || normalized(song.tonality) === normalized(filters.key))
    && (!filters.tuning || normalized(song.tuning) === normalized(filters.tuning))
    && (!filters.source || sourcesOf(song).includes(filters.source as SongSource))
    && (!filters.type || normalized(song.type) === normalized(filters.type)));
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
    sources: sourceOrder.filter(source => songs.some(song => sourcesOf(song).includes(source))),
    types: distinctValues(songs, song => song.type),
  };
}

export function SongListControls({ songs, sort, filters, defaultSortLabel, onSort, onFilters, searchable = true, showEmptyFilters = false }: { songs: Song[]; sort: SongSort; filters: SongFilters; defaultSortLabel: string; onSort: (sort: SongSort) => void; onFilters: (filters: SongFilters) => void; searchable?: boolean; showEmptyFilters?: boolean }) {
  if (!songs.length) return null;
  const options = availableSongFilters(songs);
  const bpmCount = new Set(songs.flatMap(song => song.bpm == null ? [] : [song.bpm])).size;
  const hasFilters = options.artists.length > 1 || options.keys.length > 1 || options.tunings.length > 1 || options.sources.length > 1 || options.types.length > 1;
  const activeFilters = Object.values(filters).some(Boolean);
  const filter = (name: keyof SongFilters, value: string) => onFilters({ ...filters, [name]: value });
  const select = (label: string, name: keyof SongFilters, values: string[], display: (value: string) => string = value => value): ReactNode => values.length > 1 && <label><span>{label}</span><select aria-label={`Filter by ${label.toLocaleLowerCase()}`} value={filters[name]} onChange={event => filter(name, event.currentTarget.value)}><option value="">All</option>{values.map(value => <option key={value} value={value}>{display(value)}</option>)}</select></label>;

  return <section className="song-list-controls" aria-label="Song list controls">
    {searchable && <label><span>Search in songs</span><span className="song-list-search"><input type="search" aria-label="Search in songs" value={filters.search} onChange={event => filter('search', event.currentTarget.value)} placeholder="Title or artist" />{filters.search && <button type="button" aria-label="Clear song search" onClick={() => filter('search', '')}>×</button>}</span></label>}
    <label><span>Sort</span><select aria-label="Sort songs" value={sort} onChange={event => onSort(event.currentTarget.value as SongSort)}><option value="default">{defaultSortLabel}</option><option value="title">Title A–Z</option>{options.artists.length > 1 && <option value="artist">Artist A–Z</option>}{options.keys.length > 1 && <option value="key">Key A–Z</option>}{bpmCount > 1 && <option value="bpm">BPM low–high</option>}</select></label>
    {(hasFilters || showEmptyFilters) && <div className="song-list-filters" aria-label="Filter songs"><span className="song-list-filter-title">Filter</span>{select('Artist', 'artist', options.artists)}{select('Key', 'key', options.keys)}{select('Tuning', 'tuning', options.tunings)}{select('Source', 'source', options.sources, value => sourceLabels[value as SongSource])}{select('Type', 'type', options.types)}{!hasFilters && <span className="song-list-filter-empty">No filters available for these songs.</span>}{activeFilters && <button type="button" onClick={() => onFilters(EMPTY_SONG_FILTERS)}>Clear filters</button>}</div>}
  </section>;
}

/** Owns temporary controls and resets them when the containing search, playlist, or artist changes. */
export function useSongListView(songs: Song[], resetKey: string, defaultSortLabel: string, options: { searchable?: boolean; showEmptyFilters?: boolean } = {}) {
  const [sort, setSort] = useState<SongSort>('default');
  const [filters, setFilters] = useState<SongFilters>(EMPTY_SONG_FILTERS);
  useEffect(() => { setSort('default'); setFilters(EMPTY_SONG_FILTERS); }, [resetKey]);
  const visibleSongs = useMemo(() => filterAndSortSongs(songs, sort, filters), [songs, sort, filters]);
  const isFiltered = Object.values(filters).some(Boolean);
  return {
    songs: visibleSongs,
    isDefault: sort === 'default' && !isFiltered,
    isFiltered,
    controls: <SongListControls songs={songs} sort={sort} filters={filters} defaultSortLabel={defaultSortLabel} onSort={setSort} onFilters={setFilters} searchable={options.searchable} showEmptyFilters={options.showEmptyFilters}/>,
  };
}
