type View = 'home' | 'library' | 'reader' | 'artist' | 'tuner' | 'settings';

export type NavigationState = { view?: View; song?: unknown; playlistId?: string; sharedPlaylistId?: string; catalogPlaylistId?: string };

export const sharedPlaylistIdFromLocation = (hash = location.hash): string | undefined => {
  const match = /^#shared=(.+)$/.exec(hash);
  if (!match) return undefined;
  try { return decodeURIComponent(match[1]); } catch { return undefined; }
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
