import { FilterIcon, SortIcon } from './icons';
import { SearchField } from './SharedUI';
/** Provides reusable temporary search, sorting, and filtering for song collections. */
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { Song, SongSource } from './types';
import './song-list-view.css';

export type SongSort = 'default' | 'title' | 'artist' | 'key' | 'bpm' | 'popularity';
export type SongSortDirection = 'asc' | 'desc';
/** Popularity reads most-voted first; the other sorts start ascending. */
export const naturalSortDirection = (sort: SongSort): SongSortDirection => sort === 'popularity' ? 'desc' : 'asc';
export type SongFilters = { search: string; artist: string; key: string; tuning: string; source: string; type: string };

export const EMPTY_SONG_FILTERS: SongFilters = { search: '', artist: '', key: '', tuning: '', source: '', type: '' };

const sourceLabels: Record<SongSource, string> = { catalog: 'Catalog', 'ultimate-guitar': 'Ultimate Guitar', tab4u: 'Tab4U' };
const sourceOrder: SongSource[] = ['catalog', 'ultimate-guitar', 'tab4u'];
const sourcesOf = (song: Song): SongSource[] => song.source_attributions?.length ? song.source_attributions : [song.search_source ?? 'catalog'];

const collator = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
const normalized = (value?: string) => value?.trim().replace(/\s+/g, ' ').toLocaleLowerCase() ?? '';

function compareOptional(left: string | number | undefined, right: string | number | undefined, direction: SongSortDirection = 'asc'): number {
  const leftMissing = left == null || left === '', rightMissing = right == null || right === '';
  if (leftMissing || rightMissing) return Number(leftMissing) - Number(rightMissing);
  const order = typeof left === 'number' && typeof right === 'number' ? left - right : collator.compare(String(left), String(right));
  return direction === 'desc' ? -order : order;
}

/** Returns a new visible list when controls are active and the original array for the default view. */
export function filterAndSortSongs(songs: Song[], sort: SongSort, filters: SongFilters, direction: SongSortDirection = naturalSortDirection(sort)): Song[] {
  const filtered = songs.filter(song =>
    (!filters.search || normalized(`${song.title} ${song.artist}`).includes(normalized(filters.search)))
    && (!filters.artist || normalized(song.artist) === normalized(filters.artist))
    && (!filters.key || normalized(song.tonality) === normalized(filters.key))
    && (!filters.tuning || normalized(song.tuning) === normalized(filters.tuning))
    && (!filters.source || sourcesOf(song).includes(filters.source as SongSource))
    && (!filters.type || normalized(song.type) === normalized(filters.type)));
  if (sort === 'default') return filtered.length === songs.length ? songs : filtered;
  return [...filtered].sort((left, right) => {
    if (sort === 'title') return compareOptional(left.title, right.title, direction) || compareOptional(left.artist, right.artist);
    if (sort === 'artist') return compareOptional(left.artist, right.artist, direction) || compareOptional(left.title, right.title);
    if (sort === 'key') return compareOptional(left.tonality, right.tonality, direction) || compareOptional(left.title, right.title);
    if (sort === 'popularity') return compareOptional(left.votes, right.votes, direction) || compareOptional(left.title, right.title);
    return compareOptional(left.bpm, right.bpm, direction) || compareOptional(left.title, right.title);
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

export function SongListControls({ songs, sort, direction = naturalSortDirection(sort), filters, defaultSortLabel, onSort, onFilters, searchable = true, showEmptyFilters = false }: { songs: Song[]; sort: SongSort; direction?: SongSortDirection; filters: SongFilters; defaultSortLabel: string; onSort: (sort: SongSort, direction: SongSortDirection) => void; onFilters: (filters: SongFilters) => void; searchable?: boolean; showEmptyFilters?: boolean }) {
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [sortOpen, setSortOpen] = useState(false);
  const sortRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!sortOpen) return;
    const onPointer = (event: PointerEvent) => { if (!sortRef.current?.contains(event.target as Node)) setSortOpen(false); };
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') setSortOpen(false); };
    document.addEventListener('pointerdown', onPointer);
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey); };
  }, [sortOpen]);
  const filterPanelId = useId();
  if (!songs.length) return null;
  const options = availableSongFilters(songs);
  const bpmCount = new Set(songs.flatMap(song => song.bpm == null ? [] : [song.bpm])).size;
  const hasFilters = options.artists.length > 1 || options.keys.length > 1 || options.tunings.length > 1 || options.sources.length > 1 || options.types.length > 1;
  const facets = [
    { label: 'Artist', name: 'artist', values: options.artists },
    { label: 'Key', name: 'key', values: options.keys },
    { label: 'Tuning', name: 'tuning', values: options.tunings },
    { label: 'Source', name: 'source', values: options.sources },
    { label: 'Type', name: 'type', values: options.types },
  ] as const;
  const activeFacets = facets.filter(facet => filters[facet.name]);
  const filter = (name: keyof SongFilters, value: string) => onFilters({ ...filters, [name]: value });
  const displayValue = (name: keyof SongFilters, value: string) => name === 'source' ? sourceLabels[value as SongSource] ?? value : value;
  const clearFacets = () => onFilters({ ...EMPTY_SONG_FILTERS, search: filters.search });
  const visibleCount = filterAndSortSongs(songs, 'default', filters).length;

  return <section className="song-list-controls" aria-label="Song list controls">
    <div className="song-list-toolbar">
      {searchable && <div className="song-list-search-label"><SearchField className="song-list-search" label="Search in songs" placeholder="Title or artist" value={filters.search} onChange={value => filter('search', value)} clearLabel="Clear song search" /></div>}
      <div className="song-list-sort" ref={sortRef}><button type="button" className="song-list-icon-button" aria-label="Sort songs" title="Sort" aria-expanded={sortOpen} aria-haspopup="menu" onClick={() => setSortOpen(!sortOpen)}><SortIcon /></button>{sortOpen && <div className="song-list-sort-menu" role="menu" aria-label="Sort songs">{([['default', defaultSortLabel], ['title', direction === 'desc' && sort === 'title' ? 'Title Z\u2013A' : 'Title A\u2013Z'], ...(options.artists.length > 1 ? [['artist', direction === 'desc' && sort === 'artist' ? 'Artist Z\u2013A' : 'Artist A\u2013Z']] : []), ...(options.keys.length > 1 ? [['key', direction === 'desc' && sort === 'key' ? 'Key Z\u2013A' : 'Key A\u2013Z']] : []), ...(bpmCount > 1 ? [['bpm', direction === 'desc' && sort === 'bpm' ? 'BPM high\u2013low' : 'BPM low\u2013high']] : []), ['popularity', direction === 'asc' && sort === 'popularity' ? 'Popularity (least votes)' : 'Popularity (most votes)']] as [SongSort, string][]).map(([value, label]) => <button type="button" key={value} role="menuitemradio" aria-checked={sort === value} className={sort === value ? 'is-active' : undefined} onClick={() => { onSort(value, value === sort ? direction : naturalSortDirection(value)); setSortOpen(false); }}>{label}</button>)}<button type="button" className="song-list-sort-flip" disabled={sort === 'default'} aria-label="Reverse sort direction" onClick={() => onSort(sort, direction === 'asc' ? 'desc' : 'asc')}><span aria-hidden="true">\u21c5</span> Reverse direction</button></div>}</div>
      {(hasFilters || showEmptyFilters || activeFacets.length > 0) && <button type="button" className="song-list-filter-trigger" aria-label="Filters" title="Filters" aria-expanded={filtersOpen} aria-controls={filterPanelId} onClick={() => setFiltersOpen(!filtersOpen)}><FilterIcon />{activeFacets.length > 0 && <b>{activeFacets.length}</b>}</button>}
    </div>
    {(hasFilters || showEmptyFilters || activeFacets.length > 0) && <div id={filterPanelId} className="song-list-filter-panel" hidden={!filtersOpen}>
      <div className="song-list-filters" aria-label="Filter songs">
        {facets.map(({ label, name, values }) => (values.length > 1 || filters[name]) && <label key={name}><span>{label}</span><select aria-label={`Filter by ${label.toLocaleLowerCase()}`} value={filters[name]} onChange={event => filter(name, event.currentTarget.value)}><option value="">All {label.toLocaleLowerCase()}s</option>{filters[name] && !values.includes(filters[name] as never) && <option value={filters[name]}>{displayValue(name, filters[name])}</option>}{values.map(value => <option key={value} value={value}>{displayValue(name, value)}</option>)}</select></label>)}
        {!hasFilters && activeFacets.length === 0 && <span className="song-list-filter-empty">No filters available for these songs.</span>}
      </div>
    </div>}
    {activeFacets.length > 0 && <div className="song-list-active-filters" aria-label="Active filters">{activeFacets.map(({ name, label }) => <button type="button" key={name} onClick={() => filter(name, '')} aria-label={`Remove ${label.toLocaleLowerCase()} filter: ${displayValue(name, filters[name])}`}><span>{label}: {displayValue(name, filters[name])}</span><span aria-hidden="true">&#215;</span></button>)}<button type="button" className="song-list-clear" onClick={clearFacets}>Clear filters</button></div>}
    {(activeFacets.length > 0 || filters.search) && <p className="song-list-count" role="status">{visibleCount} of {songs.length} loaded songs</p>}
  </section>;
}

/** Owns temporary controls and resets them when the containing search, playlist, or artist changes. */
export function useSongListView(songs: Song[], resetKey: string, defaultSortLabel: string, options: { searchable?: boolean; showEmptyFilters?: boolean } = {}) {
  const [sort, setSort] = useState<SongSort>('default');
  const [direction, setDirection] = useState<SongSortDirection>('asc');
  const changeSort = (next: SongSort, nextDirection: SongSortDirection) => { setSort(next); setDirection(nextDirection); };
  const [filters, setFilters] = useState<SongFilters>(EMPTY_SONG_FILTERS);
  useEffect(() => { setSort('default'); setDirection('asc'); setFilters(EMPTY_SONG_FILTERS); }, [resetKey]);
  const visibleSongs = useMemo(() => filterAndSortSongs(songs, sort, filters, direction), [songs, sort, filters]);
  const isFiltered = Object.values(filters).some(Boolean);
  return {
    songs: visibleSongs,
    isDefault: sort === 'default' && !isFiltered,
    isFiltered,
    controls: <SongListControls songs={songs} sort={sort} direction={direction} filters={filters} defaultSortLabel={defaultSortLabel} onSort={changeSort} onFilters={setFilters} searchable={options.searchable} showEmptyFilters={options.showEmptyFilters}/>,
  };
}
