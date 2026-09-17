type View = 'home' | 'library' | 'reader' | 'tuner' | 'settings';

export type NavigationState = { view?: View; song?: unknown; playlistId?: string; catalogPlaylistId?: string };

export const keepsLibraryMounted = (view: View, returnView: View) =>
  view === 'library' || (view === 'reader' && returnView === 'library');

export const keepsSearchMounted = (view: View, returnView: View) =>
  view === 'home' || (view === 'reader' && returnView === 'home');

export const playlistHistoryState = (playlistId: string): NavigationState =>
  ({ view: 'library', playlistId });

export const catalogPlaylistHistoryState = (catalogPlaylistId: string): NavigationState =>
  ({ view: 'home', catalogPlaylistId });

export const usesLoadedSong = (song: Song, demo: boolean) =>
  demo || Boolean(song.sections?.length || song.raw_content);
import type { Song } from './types';
