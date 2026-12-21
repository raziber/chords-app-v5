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
