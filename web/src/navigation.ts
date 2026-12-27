import { DRAFT_PREVIEW_SONG_ID } from './create-song/songEditorModel';

export type View = 'home' | 'library' | 'create' | 'reader' | 'artist' | 'tuner' | 'settings';

export type NavigationState = { view?: View; playlistId?: string; sharedPlaylistId?: string; catalogPlaylistId?: string };

export const sharedPlaylistIdFromLocation = (hash = location.hash): string | undefined => {
  const match = /^#shared=(.+)$/.exec(hash);
  if (!match) return undefined;
  try { return decodeURIComponent(match[1]); } catch { return undefined; }
};

/** Resolves the initial top-level view from the current URL hash. */
export const initialViewFromLocation = (hash = location.hash): View => {
  if (sharedPlaylistIdFromLocation(hash)) return 'library';
  if (hash === '#create') return 'create';
  if (hash === '#library') return 'library';
  if (hash === '#tuner') return 'tuner';
  if (hash === '#settings') return 'settings';
  return 'home';
};

export const keepsLibraryMounted = (view: View, returnView: View) =>
  view === 'library' || (view === 'reader' && returnView === 'library');

export const keepsSearchMounted = (view: View, returnView: View) =>
  view === 'home' || (view === 'reader' && returnView === 'home');

export const playlistHistoryState = (playlistId: string): NavigationState =>
  ({ view: 'library', playlistId });

export const sharedPlaylistHistoryState = (sharedPlaylistId: string): NavigationState =>
  ({ view: 'library', sharedPlaylistId });

export const catalogPlaylistHistoryState = (catalogPlaylistId: string): NavigationState =>
  ({ view: 'home', catalogPlaylistId });

/** Resets the document viewport when a newly opened song reader is committed. */
export const scrollPageToTop = (target: Pick<Window, 'scrollTo'> = window) =>
  target.scrollTo({ top: 0, left: 0, behavior: 'auto' });

export const usesLoadedSong = (song: Song, demo: boolean) =>
  demo || Boolean(song.sections?.length || song.raw_content);
import type { Song } from './types';

/** Loads stored songs directly and resolves catalog placeholders through their provider. */
export async function loadSongForReader(item: Song, demo: boolean, services: { song: (id: string) => Promise<Song>; songFromSource: (url: string, votes?: number) => Promise<Song> }): Promise<Song> {
  if (usesLoadedSong(item, demo)) return item;
  const host = item.source_url ? new URL(item.source_url).hostname : '';
  const provider = item.search_source === 'tab4u' || item.search_source === 'ultimate-guitar' || host === 'www.tab4u.com' || host === 'tabs.ultimate-guitar.com';
  const loaded = provider && item.source_url ? await services.songFromSource(item.source_url, item.votes) : await services.song(item.id);
  return !usesLoadedSong(loaded, demo) && loaded.source_url ? services.songFromSource(loaded.source_url, loaded.votes) : loaded;
}

export type TopLevelView = 'home' | 'library' | 'create' | 'tuner' | 'settings';
export const isTopLevelView = (view: View): view is TopLevelView =>
  view === 'home' || view === 'library' || view === 'create' || view === 'tuner' || view === 'settings';

/**
 * One browser-history entry as tracked by the app. `detail` marks entries that sit on top of a
 * tab root (playlists, editors); `overlay` marks an entry that only exists to host an open sheet.
 */
export type StackEntry = { id: number; view: View; songId?: string; detail?: boolean; overlay?: 'queue' };

/** Mirror of the browser history session: entries in order plus the active index. */
export type NavStack = { entries: StackEntry[]; index: number };

export const createStack = (entries: StackEntry[]): NavStack => ({ entries, index: entries.length - 1 });

export const currentEntry = (stack: NavStack): StackEntry | undefined => stack.entries[stack.index];

/** Pushing discards forward entries, exactly like `history.pushState`. */
export const pushEntry = (stack: NavStack, entry: StackEntry): NavStack =>
  ({ entries: [...stack.entries.slice(0, stack.index + 1), entry], index: stack.index + 1 });

/** Moves to a known entry (popstate). Undefined when the entry is not part of this session's stack. */
export const moveToEntry = (stack: NavStack, id: number): NavStack | undefined => {
  const index = stack.entries.findIndex(entry => entry.id === id);
  return index < 0 ? undefined : { entries: stack.entries, index };
};

/** Replaces the active entry without changing the stack length (`history.replaceState`). */
export const replaceEntry = (stack: NavStack, entry: StackEntry): NavStack =>
  ({ entries: stack.entries.map((item, index) => index === stack.index ? entry : item), index: stack.index });

export type TabPlan = { kind: 'stay' } | { kind: 'pop'; delta: number } | { kind: 'push' };

const isRootOf = (entry: StackEntry, view: View) => entry.view === view && !entry.detail && !entry.overlay;

/**
 * Decides how a top-level tab tap changes history: the active tab root is a no-op, a tab root
 * already below is returned to with `history.go`, anything else is a new entry.
 */
export const planTabNavigation = (stack: NavStack, next: View): TabPlan => {
  const current = currentEntry(stack);
  if (current && isRootOf(current, next)) return { kind: 'stay' };
  for (let index = stack.index - 1; index >= 0; index--) {
    if (isRootOf(stack.entries[index], next)) return { kind: 'pop', delta: index - stack.index };
  }
  return { kind: 'push' };
};

/** Nearest reader entry below the active one for a song, so the now-playing bar can pop back to it. */
export const readerEntryDelta = (stack: NavStack, songId: string): number | undefined => {
  for (let index = stack.index - 1; index >= 0; index--) {
    const entry = stack.entries[index];
    if (entry.view === 'reader' && entry.songId === songId && !entry.overlay) return index - stack.index;
  }
  return undefined;
};

/** The now-playing bar is a way back to the reader, so it only appears elsewhere in the app. */
export const nowPlayingVisible = (view: View, hasSong: boolean) => hasSong && view !== 'reader';

/** Whether a deep-linked view needs a home entry underneath so Back lands on home instead of leaving. */
export const needsHomeSeed = (view: View, hasAppState: boolean) => view !== 'home' && !hasAppState;

/** The slice of an app history state that determines how its entry behaves in the stack. */
export type EntrySource = { view?: View; song?: { id: string }; draftMode?: string; playlistId?: string; sharedPlaylistId?: string; catalogPlaylistId?: string; editingDraft?: unknown; editingSong?: unknown; personalEditSong?: unknown; overlay?: 'queue' };

/** Builds the stack entry for a history state; drafts and previews never identify a now-playing song. */
export const entryFromState = (state: EntrySource, id: number): StackEntry => {
  const view = state.view ?? 'home';
  const songId = view === 'reader' && !state.draftMode && state.song && state.song.id !== DRAFT_PREVIEW_SONG_ID ? state.song.id : undefined;
  const detail = Boolean(state.playlistId || state.sharedPlaylistId || state.catalogPlaylistId || state.editingDraft || state.editingSong || state.personalEditSong);
  return { id, view, ...(songId ? { songId } : {}), ...(detail ? { detail } : {}), ...(state.overlay ? { overlay: state.overlay } : {}) };
};

/** Opening a song from a plain reader replaces its entry so song-to-song hops stay one history step; drafts and queue overlays always push. */
export const replacesReaderEntry = (current: StackEntry | undefined, draftMode: boolean) =>
  Boolean(current && current.view === 'reader' && !current.overlay && !draftMode);

/** Home from anywhere: stay on the home root, pop a whole chain to a home root below, otherwise replace the active entry. */
export const planHomeNavigation = (stack: NavStack): { kind: 'stay' } | { kind: 'pop'; delta: number } | { kind: 'replace' } => {
  const plan = planTabNavigation(stack, 'home');
  return plan.kind === 'push' ? { kind: 'replace' } : plan;
};
