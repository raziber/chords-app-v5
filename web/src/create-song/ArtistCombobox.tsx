/**
 * Accessible ARIA combobox/listbox for choosing an existing artist or entering a
 * new artist name in the Create song editor.
 */
import {
  useEffect,
  useMemo,
  useRef,
  useState,
  type FocusEvent,
  type KeyboardEvent,
} from 'react';
import { api } from '../api';
import type { SavedArtist, Song } from '../types';
import {
  aggregateExistingArtists,
  buildArtistComboboxOptions,
  createArtistSearchController,
  formatArtistSuggestionMeta,
  resolveArtistComboboxKey,
  type ArtistComboboxOption,
  type ArtistSearchController,
} from './artistSearch';

export type ArtistComboboxProps = {
  id: string;
  value: string;
  onChange: (value: string) => void;
  savedArtists?: readonly SavedArtist[];
  librarySongs?: readonly Song[];
  /** Enables debounced catalog search (`POST /songs/search`); false when signed out in live mode. */
  canSearchCatalog?: boolean;
  searchCatalog?: (query: string, signal?: AbortSignal) => Promise<Song[]>;
  placeholder?: string;
  maxLength?: number;
};

const defaultSearchCatalog = (query: string, signal?: AbortSignal): Promise<Song[]> =>
  api.search(query, 1, undefined, signal).then((response) => response.results ?? []);

export function ArtistCombobox({
  id,
  value,
  onChange,
  savedArtists = [],
  librarySongs = [],
  canSearchCatalog = true,
  searchCatalog = defaultSearchCatalog,
  placeholder = 'Search or enter artist (optional)',
  maxLength = 200,
}: ArtistComboboxProps) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);
  const [catalogSongs, setCatalogSongs] = useState<Song[]>([]);
  const [searching, setSearching] = useState(false);
  const [brokenPhotos, setBrokenPhotos] = useState<Record<string, true>>({});

  const containerRef = useRef<HTMLDivElement>(null);
  const searchCatalogRef = useRef(searchCatalog);
  searchCatalogRef.current = searchCatalog;
  const controllerRef = useRef<ArtistSearchController | null>(null);

  useEffect(() => {
    const controller = createArtistSearchController({
      searchCatalog: (query, signal) => searchCatalogRef.current(query, signal),
      onState: (next) => {
        setCatalogSongs(next.catalogSongs);
        setSearching(next.searching);
      },
    });
    controllerRef.current = controller;
    return () => {
      controller.dispose();
      controllerRef.current = null;
    };
  }, []);

  useEffect(() => {
    controllerRef.current?.query(value, canSearchCatalog);
  }, [value, canSearchCatalog]);

  const suggestions = useMemo(
    () =>
      aggregateExistingArtists({
        savedArtists,
        librarySongs,
        catalogSongs,
        query: value,
      }),
    [savedArtists, librarySongs, catalogSongs, value],
  );

  const options = useMemo(
    () => buildArtistComboboxOptions(suggestions, value),
    [suggestions, value],
  );

  useEffect(() => {
    if (!open || options.length === 0) {
      setActiveIndex(-1);
    } else if (activeIndex >= options.length) {
      setActiveIndex(options.length - 1);
    }
  }, [open, options.length, activeIndex]);

  const listboxId = `${id}-listbox`;
  const showListbox = open && (options.length > 0 || searching);
  const activeOptionId =
    showListbox && activeIndex >= 0 && activeIndex < options.length
      ? `${listboxId}-opt-${activeIndex}`
      : undefined;

  const selectOption = (option: ArtistComboboxOption) => {
    onChange(option.kind === 'existing' ? option.artist.name : option.name);
    setOpen(false);
    setActiveIndex(-1);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    const action = resolveArtistComboboxKey({
      key: event.key,
      open: showListbox,
      activeIndex,
      optionCount: options.length,
    });
    if (action.type === 'none') return;
    if (action.type === 'open') {
      event.preventDefault();
      setOpen(true);
      setActiveIndex(action.activeIndex);
      return;
    }
    if (action.type === 'highlight') {
      event.preventDefault();
      setActiveIndex(action.activeIndex);
      return;
    }
    if (action.type === 'select') {
      event.preventDefault();
      selectOption(options[action.index]);
      return;
    }
    if (action.type === 'close') {
      if (action.preventDefault) event.preventDefault();
      setOpen(false);
      setActiveIndex(-1);
    }
  };

  const handleBlur = (event: FocusEvent<HTMLDivElement>) => {
    const nextFocused = event.relatedTarget as Node | null;
    if (nextFocused && containerRef.current?.contains(nextFocused)) return;
    setOpen(false);
    setActiveIndex(-1);
  };

  return (
    <div className="create-artist-combobox" ref={containerRef} onBlur={handleBlur}>
      <input
        id={id}
        type="text"
        role="combobox"
        aria-autocomplete="list"
        aria-expanded={showListbox}
        aria-controls={showListbox ? listboxId : undefined}
        aria-activedescendant={activeOptionId}
        autoComplete="off"
        value={value}
        maxLength={maxLength}
        placeholder={placeholder}
        onFocus={() => setOpen(true)}
        onKeyDown={handleKeyDown}
        onChange={(event) => {
          onChange(event.target.value);
          setOpen(true);
        }}
      />
      {showListbox && (
        <div
          id={listboxId}
          className="create-artist-listbox"
          role="listbox"
          aria-label="Matching artists"
        >
          {options.map((option, index) => {
            const optionId = `${listboxId}-opt-${index}`;
            const isActive = index === activeIndex;
            if (option.kind === 'new') {
              return (
                <div
                  key={`new:${option.name}`}
                  id={optionId}
                  role="option"
                  aria-selected={isActive}
                  className={`create-artist-option is-new${isActive ? ' is-active' : ''}`}
                  onMouseDown={(event) => event.preventDefault()}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectOption(option)}
                >
                  <span className="create-artist-option-avatar is-new" aria-hidden="true">+</span>
                  <span className="create-artist-option-body">
                    <span className="create-artist-option-name">Use “{option.name}” as new artist</span>
                    <span className="create-artist-option-meta">New artist</span>
                  </span>
                </div>
              );
            }
            const { artist } = option;
            const showPhoto = Boolean(artist.photoUrl && !brokenPhotos[artist.key]);
            const initial = artist.name.trim().slice(0, 1).toUpperCase() || '♪';
            return (
              <div
                key={artist.key}
                id={optionId}
                role="option"
                aria-selected={isActive}
                className={`create-artist-option${isActive ? ' is-active' : ''}`}
                onMouseDown={(event) => event.preventDefault()}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => selectOption(option)}
              >
                <span className="create-artist-option-avatar" aria-hidden="true">
                  {showPhoto ? (
                    <img
                      src={artist.photoUrl}
                      alt=""
                      loading="lazy"
                      onError={() =>
                        setBrokenPhotos((current) => ({ ...current, [artist.key]: true }))
                      }
                    />
                  ) : (
                    initial
                  )}
                </span>
                <span className="create-artist-option-body">
                  <span className="create-artist-option-name">{artist.name}</span>
                  <span className="create-artist-option-meta">
                    {formatArtistSuggestionMeta(artist)}
                  </span>
                </span>
              </div>
            );
          })}
          {searching && (
            <div className="create-artist-listbox-status" role="status">
              Searching artists…
            </div>
          )}
        </div>
      )}
    </div>
  );
}
