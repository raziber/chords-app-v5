type View = 'home' | 'library' | 'reader' | 'tuner' | 'settings';

export type NavigationState = { view?: View; song?: unknown; playlistId?: string; catalogPlaylistId?: string };
export type ListPositionSnapshot = { view: View; scrollY: number };

export const keepsLibraryMounted = (view: View, returnView: View) =>
  view === 'library' || (view === 'reader' && returnView === 'library');

export const keepsSearchMounted = (view: View, returnView: View) =>
  view === 'home' || (view === 'reader' && returnView === 'home');

export const playlistHistoryState = (playlistId: string): NavigationState =>
  ({ view: 'library', playlistId });

export const catalogPlaylistHistoryState = (catalogPlaylistId: string): NavigationState =>
  ({ view: 'home', catalogPlaylistId });

/** Captures a list viewport before opening a song so browser Back can restore it. */
export const captureListPosition = (view: View, scrollY: number): ListPositionSnapshot =>
  ({ view, scrollY: Math.max(0, scrollY) });

/** Returns a saved viewport only when navigation returns to the list that produced it. */
export const restoredListScrollY = (snapshot: ListPositionSnapshot | undefined, view: View): number | undefined =>
  snapshot?.view === view ? snapshot.scrollY : undefined;

/** Restores a previously captured document viewport without animated movement. */
export const scrollPageToPosition = (scrollY: number, target: Pick<Window, 'scrollTo'> = window) =>
  target.scrollTo({ top: scrollY, left: 0, behavior: 'auto' });

/** Resets the document viewport when a newly opened song reader is committed. */
export const scrollPageToTop = (target: Pick<Window, 'scrollTo'> = window) =>
  target.scrollTo({ top: 0, left: 0, behavior: 'auto' });

export const usesLoadedSong = (song: Song, demo: boolean) =>
  demo || Boolean(song.sections?.length || song.raw_content);
import type { Song } from './types';
