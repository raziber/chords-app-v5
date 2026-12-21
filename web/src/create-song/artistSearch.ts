/**
 * Existing-artist aggregation, ranking, combobox keyboard navigation, and
 * debounced catalog lookup controller for the Create song artist field.
 *
 * Combines locally available library data (saved artists + library songs) with
 * catalog-only `POST /songs/search` results so users can pick an existing artist
 * already in the app or freely enter a new artist name.
 */
import type { SavedArtist, Song } from '../types';

export type ArtistSuggestion = {
  /** Normalized lookup key matching backend `normalizeText` semantics. */
  key: string;
  /** Canonical display name to fill when selected. */
  name: string;
  /** Number of distinct songs known for this artist across library and catalog results. */
  songCount: number;
  /** Optional safe HTTP(S) artist photo URL when available from song metadata. */
  photoUrl?: string;
  /** Whether the artist is in the user's saved artists list. */
  saved: boolean;
  /** Where this artist entry came from. */
  source: 'library' | 'catalog' | 'both';
};

export type ArtistComboboxOption =
  | { kind: 'existing'; artist: ArtistSuggestion }
  | { kind: 'new'; name: string };

export const ARTIST_SEARCH_DEBOUNCE_MS = 240;
export const DEFAULT_ARTIST_SUGGESTION_LIMIT = 8;

/** Normalizes artist text consistently with catalog search (case-, accent-, and punctuation-insensitive). */
export function normalizeArtistQuery(value: string): string {
  return String(value ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLocaleLowerCase()
    .replace(/[^\p{L}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

/** Validates an artist photo URL so only safe HTTP(S) images are rendered. */
export function safeArtistPhotoUrl(url?: string | null): string | undefined {
  if (typeof url !== 'string') return undefined;
  const trimmed = url.trim();
  if (!trimmed) return undefined;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' || parsed.protocol === 'http:' ? parsed.toString() : undefined;
  } catch {
    return undefined;
  }
}

type AggregateBucket = {
  key: string;
  name: string;
  nameFromCatalog: boolean;
  songIds: Set<string>;
  photoUrl?: string;
  saved: boolean;
  inLibrary: boolean;
  inCatalog: boolean;
};

function artistMatchRank(key: string, name: string, term: string, rawTerm: string): number {
  if (!term) return 0;
  if (key === term || name.toLocaleLowerCase() === rawTerm) return 0;
  if (key.startsWith(term) || name.toLocaleLowerCase().startsWith(rawTerm)) return 1;
  if (key.split(' ').some((word) => word.startsWith(term))) return 2;
  if (key.includes(term) || name.toLocaleLowerCase().includes(rawTerm)) return 3;
  return -1;
}

/**
 * Merges saved artists, library songs, and catalog search results into ranked
 * existing-artist suggestions filtered by `query`.
 */
export function aggregateExistingArtists({
  savedArtists = [],
  librarySongs = [],
  catalogSongs = [],
  query,
  limit = DEFAULT_ARTIST_SUGGESTION_LIMIT,
}: {
  savedArtists?: readonly SavedArtist[];
  librarySongs?: readonly Song[];
  catalogSongs?: readonly Song[];
  query: string;
  limit?: number;
}): ArtistSuggestion[] {
  const buckets = new Map<string, AggregateBucket>();

  const upsert = (
    rawName: string,
    opts: {
      songId?: string;
      photoUrl?: string | null;
      saved?: boolean;
      inLibrary?: boolean;
      inCatalog?: boolean;
    },
  ) => {
    const name = rawName.trim();
    const key = normalizeArtistQuery(name);
    if (!name || !key) return;
    const existing = buckets.get(key);
    const photoUrl = safeArtistPhotoUrl(opts.photoUrl);
    if (existing) {
      if (opts.inCatalog && !existing.nameFromCatalog) {
        existing.name = name;
        existing.nameFromCatalog = true;
      }
      if (opts.songId) existing.songIds.add(opts.songId);
      if (!existing.photoUrl && photoUrl) existing.photoUrl = photoUrl;
      if (opts.saved) existing.saved = true;
      if (opts.inLibrary) existing.inLibrary = true;
      if (opts.inCatalog) existing.inCatalog = true;
      return;
    }
    const songIds = new Set<string>();
    if (opts.songId) songIds.add(opts.songId);
    buckets.set(key, {
      key,
      name,
      nameFromCatalog: Boolean(opts.inCatalog),
      songIds,
      photoUrl,
      saved: Boolean(opts.saved),
      inLibrary: Boolean(opts.inLibrary),
      inCatalog: Boolean(opts.inCatalog),
    });
  };

  for (const artist of savedArtists) {
    upsert(artist.name, { saved: true, inLibrary: true });
  }

  for (const song of librarySongs) {
    const trimmed = song.artist?.trim() ?? '';
    // Skip auto-defaulted "Original" placeholder on user-owned songs unless saved explicitly.
    if (!trimmed || (song.user_owned && trimmed.toLocaleLowerCase() === 'original')) continue;
    upsert(trimmed, {
      songId: song.id,
      photoUrl: song.artist_cover_url,
      inLibrary: true,
    });
  }

  for (const song of catalogSongs) {
    const trimmed = song.artist?.trim() ?? '';
    if (!trimmed) continue;
    upsert(trimmed, {
      songId: song.id,
      photoUrl: song.artist_cover_url,
      inCatalog: true,
    });
  }

  const rawTerm = query.trim().toLocaleLowerCase();
  const term = normalizeArtistQuery(query);
  const scored: Array<{ suggestion: ArtistSuggestion; rank: number }> = [];

  for (const bucket of buckets.values()) {
    if (!term && !rawTerm && !bucket.inLibrary) continue;
    const rank = term || rawTerm ? artistMatchRank(bucket.key, bucket.name, term, rawTerm) : 0;
    if (rank < 0) continue;
    const source: ArtistSuggestion['source'] =
      bucket.inLibrary && bucket.inCatalog
        ? 'both'
        : bucket.inCatalog
          ? 'catalog'
          : 'library';
    scored.push({
      rank,
      suggestion: {
        key: bucket.key,
        name: bucket.name,
        songCount: bucket.songIds.size,
        ...(bucket.photoUrl ? { photoUrl: bucket.photoUrl } : {}),
        saved: bucket.saved,
        source,
      },
    });
  }

  scored.sort((left, right) =>
    left.rank - right.rank
    || Number(right.suggestion.saved) - Number(left.suggestion.saved)
    || right.suggestion.songCount - left.suggestion.songCount
    || left.suggestion.name.localeCompare(right.suggestion.name),
  );

  return scored.slice(0, Math.max(0, limit)).map((entry) => entry.suggestion);
}

/**
 * Builds the listbox option list: existing artist matches plus a "Use <typed> as new artist"
 * affordance whenever the typed value does not already exactly match an existing artist.
 */
export function buildArtistComboboxOptions(
  suggestions: readonly ArtistSuggestion[],
  inputValue: string,
): ArtistComboboxOption[] {
  const options: ArtistComboboxOption[] = suggestions.map((artist) => ({
    kind: 'existing',
    artist,
  }));
  const trimmed = inputValue.trim();
  const normalized = normalizeArtistQuery(trimmed);
  const hasExactMatch =
    Boolean(trimmed) &&
    suggestions.some(
      (artist) =>
        (normalized && artist.key === normalized) ||
        artist.name.toLocaleLowerCase() === trimmed.toLocaleLowerCase(),
    );
  if (trimmed && !hasExactMatch) {
    options.push({ kind: 'new', name: trimmed });
  }
  return options;
}

/** Formats concise secondary metadata for an existing artist option. */
export function formatArtistSuggestionMeta(artist: ArtistSuggestion): string {
  const countLabel =
    artist.songCount > 0 ? `${artist.songCount} ${artist.songCount === 1 ? 'song' : 'songs'}` : '';
  if (artist.saved && countLabel) return `Saved · ${countLabel}`;
  if (countLabel) return countLabel;
  if (artist.saved) return 'Saved artist';
  return 'Existing artist';
}

export type ComboboxKeyAction =
  | { type: 'none' }
  | { type: 'open'; activeIndex: number }
  | { type: 'highlight'; activeIndex: number }
  | { type: 'select'; index: number }
  | { type: 'close'; preventDefault: boolean };

/** Resolves ARIA combobox keyboard transitions purely so navigation is deterministic. */
export function resolveArtistComboboxKey({
  key,
  open,
  activeIndex,
  optionCount,
}: {
  key: string;
  open: boolean;
  activeIndex: number;
  optionCount: number;
}): ComboboxKeyAction {
  if (key === 'ArrowDown') {
    if (optionCount <= 0) return { type: 'none' };
    if (!open) return { type: 'open', activeIndex: 0 };
    const next = activeIndex < 0 ? 0 : (activeIndex + 1) % optionCount;
    return { type: 'highlight', activeIndex: next };
  }
  if (key === 'ArrowUp') {
    if (optionCount <= 0) return { type: 'none' };
    if (!open) return { type: 'open', activeIndex: optionCount - 1 };
    const next = activeIndex <= 0 ? optionCount - 1 : activeIndex - 1;
    return { type: 'highlight', activeIndex: next };
  }
  if (key === 'Enter') {
    if (open && activeIndex >= 0 && activeIndex < optionCount) {
      return { type: 'select', index: activeIndex };
    }
    return { type: 'none' };
  }
  if (key === 'Escape') {
    return open ? { type: 'close', preventDefault: true } : { type: 'none' };
  }
  if (key === 'Tab') {
    return open ? { type: 'close', preventDefault: false } : { type: 'none' };
  }
  return { type: 'none' };
}

export type ArtistSearchState = {
  catalogSongs: Song[];
  searching: boolean;
};

export type ArtistSearchController = {
  query: (value: string, enabled: boolean) => void;
  dispose: () => void;
};

/**
 * Debounced catalog search controller with `AbortController` + request-ID stale
 * cancellation. Preserves existing catalog songs while replacement results load
 * and clears catalog results only when the input is emptied.
 */
export function createArtistSearchController({
  searchCatalog,
  onState,
  debounceMs = ARTIST_SEARCH_DEBOUNCE_MS,
}: {
  searchCatalog: (query: string, signal?: AbortSignal) => Promise<Song[]>;
  onState: (state: ArtistSearchState) => void;
  debounceMs?: number;
}): ArtistSearchController {
  let state: ArtistSearchState = { catalogSongs: [], searching: false };
  let requestId = 0;
  let timer: ReturnType<typeof setTimeout> | undefined;
  let controller: AbortController | undefined;
  let disposed = false;

  const emit = (next: ArtistSearchState) => {
    state = next;
    if (!disposed) onState(next);
  };

  const cancelPending = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
    controller?.abort();
    controller = undefined;
  };

  return {
    query(value: string, enabled: boolean) {
      if (disposed) return;
      const trimmed = value.trim();
      const normalized = normalizeArtistQuery(trimmed);
      const id = ++requestId;
      cancelPending();

      if (!enabled || normalized.length < 2) {
        const nextSongs = normalized.length === 0 ? [] : state.catalogSongs;
        if (state.searching || nextSongs !== state.catalogSongs) {
          emit({ catalogSongs: nextSongs, searching: false });
        }
        return;
      }

      timer = setTimeout(() => {
        timer = undefined;
        if (disposed || id !== requestId) return;
        const activeController = new AbortController();
        controller = activeController;
        emit({ catalogSongs: state.catalogSongs, searching: true });

        void searchCatalog(trimmed, activeController.signal).then(
          (results) => {
            if (disposed || id !== requestId) return;
            if (controller === activeController) controller = undefined;
            emit({ catalogSongs: results, searching: false });
          },
          () => {
            if (disposed || id !== requestId) return;
            if (controller === activeController) controller = undefined;
            emit({ catalogSongs: state.catalogSongs, searching: false });
          },
        );
      }, debounceMs);
    },

    dispose() {
      disposed = true;
      requestId += 1;
      cancelPending();
    },
  };
}
