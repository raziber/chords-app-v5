type View = 'home' | 'library' | 'reader' | 'tuner' | 'settings';

export type NavigationState = { view?: View; song?: unknown; playlistId?: string };

export const keepsLibraryMounted = (view: View, returnView: View) =>
  view === 'library' || (view === 'reader' && returnView === 'library');

export const playlistHistoryState = (playlistId: string): NavigationState =>
  ({ view: 'library', playlistId });
