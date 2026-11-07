/** Provides reusable temporary search, sorting, and filtering for song collections. */
import { useEffect, useId, useMemo, useState } from 'react';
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
  const [filtersOpen, setFiltersOpen] = useState(false);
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
      {searchable && <label className="song-list-search-label"><span className="song-list-control-label">Search in songs</span><span className="song-list-search"><svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="6.5"/><path d="m15.5 15.5 5 5"/></svg><input type="search" aria-label="Search in songs" value={filters.search} onChange={event => filter('search', event.currentTarget.value)} placeholder="Title or artist" />{filters.search && <button type="button" aria-label="Clear song search" onClick={() => filter('search', '')}>&#215;</button>}</span></label>}
      <label className="song-list-sort"><span className="song-list-control-label">Sort:</span><select aria-label="Sort songs" value={sort} onChange={event => onSort(event.currentTarget.value as SongSort)}><option value="default">{defaultSortLabel}</option><option value="title">Title A&#8211;Z</option>{options.artists.length > 1 && <option value="artist">Artist A&#8211;Z</option>}{options.keys.length > 1 && <option value="key">Key A&#8211;Z</option>}{bpmCount > 1 && <option value="bpm">BPM low&#8211;high</option>}</select></label>
      {(hasFilters || showEmptyFilters || activeFacets.length > 0) && <button type="button" className="song-list-filter-trigger" aria-expanded={filtersOpen} aria-controls={filterPanelId} onClick={() => setFiltersOpen(!filtersOpen)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M7 12h10M10 17h4"/></svg>Filters {activeFacets.length > 0 && <b>{activeFacets.length}</b>}</button>}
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
