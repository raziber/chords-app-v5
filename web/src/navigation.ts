type View = 'home' | 'library' | 'reader' | 'tuner' | 'settings';

export const keepsLibraryMounted = (view: View, returnView: View) =>
  view === 'library' || (view === 'reader' && returnView === 'library');
