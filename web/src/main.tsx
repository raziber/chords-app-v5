import { AccountMenu } from './AccountMenu';
import { applyAccent, loadAccent } from './accent';
import { SearchField } from './SharedUI';
import './icon-images.css';
import { CreateIcon, SearchIcon, QueueFilledIcon } from './icons';
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import { api, getToken, isDemo, setSessionRefresher, setToken } from './api';
import { ArtistScreen } from './ArtistScreen';
import { shouldPromptGoogleOneTap, showSignInGate } from './authLayout';
import { clearCognitoSession, cognitoEnabled, openingSignIn, peekStoredCognitoSession, refreshCognitoSession, restoreCognitoSession, startCognitoSignIn } from './cognitoSession';
import { fontPreferencesFrom, fontScriptForSong, getFontPreferences, saveFontPreference, saveHeadingFont, type FontPreferences, type FontScript, type SongFont } from './hebrewFont';
import { LibraryScreen } from './LibraryScreen';
import { SettingsScreen } from './SettingsScreen';
import { CreateSongScreen } from './create-song/CreateSongScreen';
import { clearCreateSongDraft, DRAFT_PREVIEW_SONG_ID, loadCreateSongDraft, prepareSavedDraftForReader, type SongDraft } from './create-song/songEditorModel';
import { SongPage } from './song-page/SongPage';
import { QueueSheet } from './song-page/QueueSheet';
import { SearchScreen } from './SearchScreen';
import { activateQueuedSong, addSongToQueue, clearQueue, insertHistorySongIntoQueue, loadQueue, queueFromSource, queueNeedsFallback, queueWithCurrentSong, removeQueuedSong, removeSongFromQueue, reorderQueuedSong, restoreQueuedSong, saveQueue } from './songQueue';
import { loadSongHistory, recordSong, removeSongFromHistory, saveSongHistory } from './songHistory';
import { loadRecommendationDiscovery, saveRecommendationDiscovery } from './recommendationPreferences';
import { TunerScreen } from './TunerScreen';
import { TuningForkIcon } from './TuningForkIcon';
import { NowPlaying } from './NowPlaying';
import { catalogPlaylistHistoryState, createStack, currentEntry, entryFromState, initialViewFromLocation, moveToEntry, needsHomeSeed, planHomeNavigation, replaceEntry, replacesReaderEntry, nowPlayingVisible, planTabNavigation, playlistHistoryState, pushEntry, readerEntryDelta, type NavStack, type StackEntry, sharedPlaylistHistoryState, sharedPlaylistIdFromLocation, scrollPageToTop, type View } from './navigation';
import { useTransientNotice } from './notice';
import { openSongWithCache, songCache, songReaderKey, songStubFromLoaded } from './songCache';
import { chordShapeCache } from './song-page/chordShapeCache';
import { captureReaderPosition, getReaderDisplayPreferences, readerDisplayPreferencesFrom, restoredReaderScrollY, saveReaderDisplayPreferences, type ReaderDisplayPreferences, type ReaderPositionSnapshot } from './readerDisplayPreferences';
import { useScreenWakeLock } from './useScreenWakeLock';
import { useMobileHeaderScroll } from './useMobileHeaderScroll';
import type { Playlist, PlaylistItem, SavedArtist, Song } from './types';
import packageInfo from '../package.json';
import googleSignInButton from './google-sign-in.png';
import './styles.css';
import './containment.css';
import './auth.css';
import './platform.css';
import './queue.css';
import './reader-settings.css';
import './history.css';
import './recommendation.css';
import './ember.css';

type Library = { playlists: Playlist[]; items: PlaylistItem[]; songs: Song[]; artists?: SavedArtist[] };
type ReaderDraftMode = 'preview' | 'draft';
type AppHistoryState = { view?: View; song?: Song; originalSong?: Song; draftMode?: ReaderDraftMode; draftSource?: Song; editingDraft?: Song; editingSong?: Song; personalEditSong?: Song; personalOriginalSong?: Song; createDraft?: SongDraft; createBaselineDraft?: SongDraft | null; artist?: string; playlistId?: string; sharedPlaylistId?: string; catalogPlaylistId?: string; navigationId?: number; overlay?: 'queue' };
declare global { interface Window { google?: { accounts: { id: { initialize: (config: unknown) => void; renderButton: (element: HTMLElement, config: unknown) => void; prompt: () => void; disableAutoSelect: () => void } } } } }

function App() {
  const [accent, setAccent] = useState(loadAccent);
  useLayoutEffect(() => { applyAccent(accent); }, [accent]);
const [sharedPlaylistId, setSharedPlaylistId] = useState(() => sharedPlaylistIdFromLocation()); const [view, setView] = useState<View>(() => initialViewFromLocation()); const [song, setSong] = useState<Song>(); const [originalSong, setOriginalSong] = useState<Song>(); const [readerDraftMode, setReaderDraftMode] = useState<ReaderDraftMode>(); const [readerDraftSource, setReaderDraftSource] = useState<Song>(); const [editingDraft, setEditingDraft] = useState<Song>(); const [editingSong, setEditingSong] = useState<Song>(); const [personalEditSong, setPersonalEditSong] = useState<Song>(); const [personalOriginalSong, setPersonalOriginalSong] = useState<Song>(); const [createDraft, setCreateDraft] = useState<SongDraft>(); const [createBaselineDraft, setCreateBaselineDraft] = useState<SongDraft | null | undefined>(); const [artist, setArtist] = useState<string>(); const [queue, setQueue] = useState(loadQueue); const [songHistory, setSongHistory] = useState(loadSongHistory); const [queueOpen, setQueueOpen] = useState(false); const [libraryPlaylistId, setLibraryPlaylistId] = useState<string>(); const [catalogPlaylistId, setCatalogPlaylistId] = useState<string>(); const [searchSession, setSearchSession] = useState(0); const [searchQuery, setSearchQuery] = useState(''); const [library, setLibrary] = useState<Library>({ playlists: [], items: [], songs: [] }); const [authStart] = useState(() => { const opening = isDemo ? { signedIn: false, settled: true } : openingSignIn(Boolean(getToken())); const stored = peekStoredCognitoSession(); if (!isDemo && stored?.usable) setToken(stored.idToken); return opening; }); const [signedIn, setSignedIn] = useState(authStart.signedIn); const [sessionSettled, setSessionSettled] = useState(authStart.settled); const [googleReady, setGoogleReady] = useState(false); const [googleError, setGoogleError] = useState<string>(); const [notice, setNotice, clearNotice] = useTransientNotice(); const [fontPreferences, setFontPreferences] = useState<FontPreferences>(getFontPreferences); const [displayPreferences, setDisplayPreferences] = useState<ReaderDisplayPreferences>(getReaderDisplayPreferences); const [preferencesReady, setPreferencesReady] = useState(false); const pendingReaderPosition = useRef<ReaderPositionSnapshot>(); const createDirtyRef = useRef(false);
  const [recommendationDiscovery, setRecommendationDiscovery] = useState(loadRecommendationDiscovery);
  const [libraryReady, setLibraryReady] = useState(isDemo);
  const [playlistNotice, setPlaylistNotice, clearPlaylistNotice] = useTransientNotice(undefined, 3500);
  useEffect(() => {
    const added = (event: Event) => {
      setPlaylistNotice(`Added to ${(event as CustomEvent<string>).detail}`);
    };
    window.addEventListener('chords:playlist-added', added);
    return () => { window.removeEventListener('chords:playlist-added', added); };
  }, [setPlaylistNotice]);
  // Navigation ids start from the clock so entries left by a previous page load never collide with new ones.
  const nextNavigationId = useRef(Date.now()), currentNavigationId = useRef(0);
  const navStack = useRef<NavStack>(createStack([]));
  const readerScroll = useRef(new Map<string, number>());
  const afterQueueClosed = useRef<() => void>();
  const [nowPlaying, setNowPlaying] = useState<{ song: Song; originalSong: Song }>();
  const songRequestId = useRef(0);
  const [sheetPending, setSheetPending] = useState(false);
  const scrollPositions = useRef(new Map<number, number>()), pendingNavigationScroll = useRef<number>(), preserveScrollOnSongUpdate = useRef(false);
  const [navigationSerial, setNavigationSerial] = useState(0);
  useScreenWakeLock(view === 'reader' || view === 'tuner');
  const headerHidden = useMobileHeaderScroll(view === 'reader' && Boolean(song));
  const refresh = useCallback(async () => { if (!isDemo && !getToken()) return; try { setLibrary(await api.library()); } catch (error) { setNotice(error instanceof Error ? error.message : 'Could not load your library.'); } finally { setLibraryReady(true); } }, []);
  /** Records the viewport for the active entry; a reader entry also remembers it for the now-playing bar. */
  const rememberScroll = () => {
    const y = window.scrollY, entry = currentEntry(navStack.current);
    scrollPositions.current.set(currentNavigationId.current, y);
    if (entry?.view === 'reader' && entry.songId && !entry.overlay) readerScroll.current.set(entry.songId, y);
  };
  useEffect(() => {
    const initialSharedId = sharedPlaylistIdFromLocation();
    const initialView = initialViewFromLocation();
    const initialState: AppHistoryState = initialSharedId ? sharedPlaylistHistoryState(initialSharedId) : { view: initialView };
    const initialUrl = location.pathname + location.search + (initialView === 'home' ? '' : location.hash);
    const seeded = needsHomeSeed(initialView, history.state?.navigationId !== undefined);
    const entries: StackEntry[] = [];
    if (seeded) {
      const seedId = nextNavigationId.current++;
      history.replaceState({ view: 'home', navigationId: seedId }, '', location.pathname + location.search);
      entries.push(entryFromState({ view: 'home' }, seedId));
    }
    const initialId = nextNavigationId.current++;
    if (seeded) history.pushState({ ...initialState, navigationId: initialId }, '', initialUrl);
    else history.replaceState({ ...initialState, navigationId: initialId }, '', initialUrl);
    entries.push(entryFromState(initialState, initialId));
    navStack.current = createStack(entries);
    currentNavigationId.current = initialId;
    const previousRestoration = history.scrollRestoration;
    history.scrollRestoration = 'manual';
    const pop = (event: PopStateEvent) => {
      clearNotice();
      clearPlaylistNotice();
      songRequestId.current += 1;
      setSheetPending(false);
      rememberScroll();
      const state = event.state as AppHistoryState | null;
      currentNavigationId.current = state?.navigationId ?? 0;
      navStack.current = (state?.navigationId !== undefined && moveToEntry(navStack.current, state.navigationId)) || createStack([entryFromState(state ?? {}, currentNavigationId.current)]);
      setQueueOpen(state?.overlay === 'queue');
      pendingNavigationScroll.current = scrollPositions.current.get(currentNavigationId.current) ?? 0;
      if (state?.view === 'reader' && state.song && state.song.id !== DRAFT_PREVIEW_SONG_ID) setSongHistory(current => recordSong(current, isDemo ? (state.originalSong ?? state.song!) : songStubFromLoaded(state.originalSong ?? state.song!)));
      setView(state?.view ?? 'home');
      setSong(state?.song);
      setOriginalSong(state?.originalSong ?? state?.song);
      setReaderDraftMode(state?.view === 'reader' ? state.draftMode : undefined);
      setReaderDraftSource(state?.view === 'reader' ? state.draftSource : undefined);
      if (state?.view === 'create') {
        setEditingDraft(state.editingDraft);
        setEditingSong(state.editingSong);
        setPersonalEditSong(state.personalEditSong);
        setPersonalOriginalSong(state.personalOriginalSong);
        setCreateDraft(state.createDraft);
        setCreateBaselineDraft(state.createBaselineDraft);
      } else {
        setEditingDraft(undefined);
        setEditingSong(undefined);
        setPersonalEditSong(undefined);
        setPersonalOriginalSong(undefined);
        setCreateDraft(undefined);
        setCreateBaselineDraft(undefined);
      }
      if (state?.artist) setArtist(state.artist);
      if (state?.view === 'library') { setLibraryPlaylistId(state.playlistId); setSharedPlaylistId(state.sharedPlaylistId); }
      if (state?.view === 'home') setCatalogPlaylistId(state.catalogPlaylistId);
      setNavigationSerial(current => current + 1);
      const after = afterQueueClosed.current;
      afterQueueClosed.current = undefined;
      // Deferred so the restored viewport is applied before the follow-up navigation records it.
      if (after) setTimeout(after, 0);
    };
    window.addEventListener('popstate', pop);
    return () => { window.removeEventListener('popstate', pop); history.scrollRestoration = previousRestoration; };
  }, []);
  useLayoutEffect(() => {
    if (pendingNavigationScroll.current !== undefined) {
      window.scrollTo({ top: pendingNavigationScroll.current, left: 0, behavior: 'auto' });
      pendingNavigationScroll.current = undefined;
    } else if (preserveScrollOnSongUpdate.current) {
      preserveScrollOnSongUpdate.current = false;
    } else if (view === 'reader' && song) scrollPageToTop();
  }, [view, song, artist, libraryPlaylistId, sharedPlaylistId, catalogPlaylistId, navigationSerial]);
  useLayoutEffect(() => {
    const snapshot = pendingReaderPosition.current;
    const sheet = document.querySelector<HTMLElement>('.sheet');
    if (!snapshot || !sheet) return;
    const sheetTop = window.scrollY + sheet.getBoundingClientRect().top;
    window.scrollTo({ top: restoredReaderScrollY(snapshot, { viewportHeight: window.innerHeight, sheetTop, sheetHeight: sheet.scrollHeight }), behavior: 'auto' });
    pendingReaderPosition.current = undefined;
  }, [fontPreferences, displayPreferences]);
  useEffect(() => {
    if (isDemo || !signedIn) { setPreferencesReady(false); return; }
    let active = true;
    setPreferencesReady(false);
    void api.preferences().then(async ({ preferences }) => {
      if (!active) return;
      if (preferences) {
        const fonts = fontPreferencesFrom(preferences.fonts);
        const display = readerDisplayPreferencesFrom(preferences.display);
        const discovery = preferences.recommendations?.discovery ?? loadRecommendationDiscovery();
        setFontPreferences(fonts); setDisplayPreferences(display);
        setRecommendationDiscovery(discovery); saveRecommendationDiscovery(discovery);
        saveFontPreference('hebrew', fonts.hebrew); saveFontPreference('latin', fonts.latin);
        saveHeadingFont('hebrew', fonts.heading.hebrew); saveHeadingFont('latin', fonts.heading.latin);
        saveReaderDisplayPreferences(display);
      } else {
        await api.savePreferences({ fonts: accountFonts(fontPreferences), display: displayPreferences, recommendations: { discovery: recommendationDiscovery } });
      }
      if (active) setPreferencesReady(true);
    }).catch(error => { if (active) { setPreferencesReady(true); setNotice(error instanceof Error ? `Preferences could not sync: ${error.message}` : 'Preferences could not sync.'); } });
    return () => { active = false; };
  }, [signedIn]);
  useEffect(() => {
    saveRecommendationDiscovery(recommendationDiscovery);
    if (!isDemo && signedIn && preferencesReady) void api.savePreferences({ fonts: accountFonts(fontPreferences), display: displayPreferences, recommendations: { discovery: recommendationDiscovery } }).catch(() => setNotice('Preferences could not sync.'));
  }, [signedIn, preferencesReady, fontPreferences, displayPreferences, recommendationDiscovery]);
  useEffect(() => {
    if (cognitoEnabled && !isDemo) {
      let active = true;
      const expired = () => { songCache.clear(); chordShapeCache.clear(); setSignedIn(false); };
      window.addEventListener('chords:session-expired', expired);
      setSessionRefresher(refreshCognitoSession);
      void restoreCognitoSession().then(async credential => {
        if (!active) return;
        if (credential) setToken(credential);
        const activeCredential = credential || getToken();
        setSignedIn(Boolean(activeCredential));
        setSessionSettled(true);
        setGoogleReady(true);
        if (activeCredential) await refresh();
      }).catch(() => {
        if (!active) return;
        if (getToken()) { setSignedIn(true); setSessionSettled(true); setGoogleReady(true); return; }
        setToken(''); setSignedIn(false); setSessionSettled(true); setGoogleReady(true); setGoogleError('Could not restore your session. Please sign in again.');
      });
      return () => { active = false; window.removeEventListener('chords:session-expired', expired); setSessionRefresher(); };
    }
    void refresh();
    let pendingRefresh: ((credential?: string) => void) | undefined;
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const promptGoogle = () => { if (shouldPromptGoogleOneTap(Boolean(getToken()), window.innerWidth)) window.google?.accounts.id.prompt(); };
    const expired = () => { songCache.clear(); chordShapeCache.clear(); setSignedIn(false); promptGoogle(); };
    window.addEventListener('chords:session-expired', expired);
    if (isDemo || !import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID) return () => window.removeEventListener('chords:session-expired', expired);
    setSessionRefresher(() => new Promise(resolve => {
      pendingRefresh = resolve;
      refreshTimer = setTimeout(() => { pendingRefresh = undefined; resolve(undefined); }, 15_000);
      window.google?.accounts.id.prompt();
    }));
    const script = document.createElement('script');
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.onerror = () => setGoogleError('Google sign-in could not load. Check your connection and disable blockers for accounts.google.com.');
    script.onload = () => {
      window.google?.accounts.id.initialize({ client_id: import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID, auto_select: true, use_fedcm_for_prompt: true, callback: async ({ credential }: { credential: string }) => {
        setToken(credential);
        setSignedIn(true);
        if (refreshTimer) clearTimeout(refreshTimer);
        pendingRefresh?.(credential);
        pendingRefresh = undefined;
        await refresh();
      } });
      setGoogleReady(true);
      promptGoogle();
    };
    document.head.append(script);
    return () => {
      window.removeEventListener('chords:session-expired', expired);
      setSessionRefresher();
      if (refreshTimer) clearTimeout(refreshTimer);
      pendingRefresh?.();
      script.remove();
    };
  }, [refresh]);
  /** Saves the current viewport before changing the active browser-history entry. */
  const changeRoute = (state: AppHistoryState, url: string, options?: { keepNotice?: boolean; replace?: boolean }) => {
    if (!options?.keepNotice) { clearNotice(); clearPlaylistNotice(); }
    if (state.view !== 'reader') { songRequestId.current += 1; setSheetPending(false); }
    rememberScroll();
    pendingNavigationScroll.current = 0;
    const replacing = Boolean(options?.replace) && currentEntry(navStack.current) !== undefined;
    const navigationId = replacing ? currentEntry(navStack.current)!.id : nextNavigationId.current++;
    currentNavigationId.current = navigationId;
    if (replacing) { history.replaceState({ ...state, navigationId }, '', url); navStack.current = replaceEntry(navStack.current, entryFromState(state, navigationId)); }
    else { history.pushState({ ...state, navigationId }, '', url); navStack.current = pushEntry(navStack.current, entryFromState(state, navigationId)); }
    setQueueOpen(false);
    setNavigationSerial(current => current + 1);
  };
  const formatSongOpenError = (error: unknown) => {
    const message = error instanceof Error ? error.message : 'Could not open this song.';
    if (message.includes('session expired')) { songCache.clear(); chordShapeCache.clear(); setToken(''); setSignedIn(false); }
    return message.includes('TAB4U_UNAVAILABLE') ? 'Tab4U is temporarily unavailable. Please try again.' : message.includes('CACHE_MISS') || message.includes('409') ? 'This version is not available in the web catalog yet.' : message;
  };
  const commitOpenedSong = (item: Song, loaded: Song, shown: Song, fallbackSongs?: Song[], queueSource?: string) => {
    const stub = isDemo ? loaded : songStubFromLoaded(loaded, item);
    setQueue(current => {
      const next = fallbackSongs && queueNeedsFallback(current) ? queueFromSource(fallbackSongs, item, queueSource || 'Queue') : queueWithCurrentSong(current, item);
      return next.currentIndex === 0 && next.songs.length > 0 ? { ...next, songs: [stub, ...next.songs.slice(1)] } : next;
    });
    setSongHistory(current => recordSong(current, stub));
    setOriginalSong(loaded);
    setSong(shown);
    setReaderDraftMode(undefined);
    setReaderDraftSource(undefined);
    setSheetPending(false);
    setView('reader');
    changeRoute({ view: 'reader', song: shown, originalSong: loaded }, '#song', { replace: replacesReaderEntry(currentEntry(navStack.current), Boolean(readerDraftMode)) });
  };
  const openSong = async (item: Song, fallbackSongs?: Song[], queueSource?: string) => {
    const requestId = ++songRequestId.current;
    const returnView = view;
    const returnSong = song;
    const returnOriginal = originalSong;
    setNotice(undefined);
    try {
      await openSongWithCache({
        item,
        demo: isDemo,
        cache: songCache,
        services: api,
        isCurrent: () => requestId === songRequestId.current,
        canApplyRevalidation: () => window.scrollY === 0 && !document.querySelector('[role="dialog"]'),
        onCacheHit: ({ song: shown, originalSong: loaded }) => commitOpenedSong(item, loaded, shown, fallbackSongs, queueSource),
        onCacheMiss: () => {
          setOriginalSong(item);
          setSong(item);
          setSheetPending(true);
          setView('reader');
          pendingNavigationScroll.current = 0;
        },
        onSongLoaded: ({ song: shown, originalSong: loaded }) => commitOpenedSong(item, loaded, shown, fallbackSongs, queueSource),
        onPersonalOverlay: ({ song: shown, originalSong: loaded }) => {
          preserveScrollOnSongUpdate.current = true;
          setSong(shown);
          history.replaceState({ ...(history.state ?? {}), view: 'reader', song: shown, originalSong: loaded }, '', '#song');
        },
        onRevalidated: ({ song: shown, originalSong: loaded }) => {
          preserveScrollOnSongUpdate.current = true;
          setOriginalSong(loaded);
          setSong(shown);
          history.replaceState({ ...(history.state ?? {}), view: 'reader', song: shown, originalSong: loaded }, '', '#song');
        },
        onPersonalError: error => setNotice(formatSongOpenError(error)),
      });
    } catch (error) {
      if (requestId !== songRequestId.current) return;
      setNotice(formatSongOpenError(error));
      setView(returnView);
      setSong(returnSong);
      setOriginalSong(returnOriginal);
      setSheetPending(false);
    }
  };
  useEffect(() => {
    if (view === 'reader' && song && originalSong && !readerDraftMode && !sheetPending && song.status !== 'draft' && song.id !== DRAFT_PREVIEW_SONG_ID) setNowPlaying({ song, originalSong });
  }, [view, song, originalSong, readerDraftMode, sheetPending]);
  /** Returns to the remembered song: pops to its reader entry when one is below, else reopens it at its last scroll. */
  const openNowPlaying = () => {
    if (!nowPlaying || !canLeaveCurrentView('reader')) return;
    const delta = readerEntryDelta(navStack.current, nowPlaying.song.id);
    if (delta !== undefined) { history.go(delta); return; }
    setOriginalSong(nowPlaying.originalSong);
    setSong(nowPlaying.song);
    setReaderDraftMode(undefined);
    setReaderDraftSource(undefined);
    setSheetPending(false);
    setView('reader');
    changeRoute({ view: 'reader', song: nowPlaying.song, originalSong: nowPlaying.originalSong }, '#song');
    pendingNavigationScroll.current = readerScroll.current.get(nowPlaying.song.id) ?? 0;
  };
  /** The queue sheet lives in its own history entry so Back closes it without leaving the page. */
  const openQueue = () => {
    if (queueOpen) return;
    rememberScroll();
    const base = currentEntry(navStack.current), baseState = (history.state ?? {}) as AppHistoryState;
    const navigationId = nextNavigationId.current++;
    currentNavigationId.current = navigationId;
    history.pushState({ ...baseState, overlay: 'queue', navigationId }, '', location.href);
    navStack.current = pushEntry(navStack.current, { ...(base ?? entryFromState(baseState, navigationId)), id: navigationId, overlay: 'queue' });
    setQueueOpen(true);
  };
  /** Closes the sheet by consuming its history entry; `after` runs once the page underneath is restored. */
  const closeQueue = (after?: () => void) => {
    if (currentEntry(navStack.current)?.overlay === 'queue') { afterQueueClosed.current = after; history.back(); return; }
    setQueueOpen(false);
    after?.();
  };
  useEffect(() => saveQueue(queue), [queue]);
  useEffect(() => saveSongHistory(songHistory), [songHistory]);
  const openQueueIndex = (index: number) => { const next = activateQueuedSong(queue, index); if (next === queue) return; setQueue(next); void openSong(next.songs[0]); };
  const openQueueHistoryIndex = (index: number) => { const next = restoreQueuedSong(queue, index); if (next === queue) return; setQueue(next); void openSong(next.songs[0]); };
  const addToQueue = (item: Song) => { setQueue(current => addSongToQueue(current, item)); setNotice(`Added “${item.title}” to queue.`); };
  const addHistoryToQueue = (historyIndex: number, targetIndex?: number) => { setQueue(current => insertHistorySongIntoQueue(current, historyIndex, targetIndex)); };
  const removeQueueIndex = (index: number) => { const removingCurrent = index === queue.currentIndex; const next = removeQueuedSong(queue, index); setQueue(next); if (removingCurrent && next.currentIndex >= 0) void openSong(next.songs[next.currentIndex]); };
  const setCreateDirty = useCallback((dirty: boolean) => { createDirtyRef.current = dirty; }, []);
  const canLeaveCurrentView = (next: View) => view !== 'create' || next === 'create' || !createDirtyRef.current || window.confirm('Leave song editor? Your draft stays saved on this device.');
  /** Tab taps never stack duplicates: the active root is a no-op and a root already below is returned to. */
  const navigate = (next: View, replaceCurrent = false): boolean => {
    if (!canLeaveCurrentView(next)) return false;
    const plan = replaceCurrent && next === 'home' ? planHomeNavigation(navStack.current) : planTabNavigation(navStack.current, next);
    if (plan.kind === 'stay') { if (view !== next) { songRequestId.current += 1; setSheetPending(false); setView(next); } return true; }
    if (plan.kind === 'pop') { history.go(plan.delta); return true; }
    setSong(undefined); setReaderDraftMode(undefined); setReaderDraftSource(undefined); setEditingDraft(undefined); setEditingSong(undefined); setPersonalEditSong(undefined); setPersonalOriginalSong(undefined); setCreateDraft(undefined); setCreateBaselineDraft(undefined); setLibraryPlaylistId(undefined); setSharedPlaylistId(undefined); setCatalogPlaylistId(undefined); setView(next); changeRoute({ view: next }, next === 'home' ? location.pathname : `#${next}`, { replace: replaceCurrent && next === 'home' }); return true;
  };
  const openDraft = async (item: Song) => {
    setNotice(undefined);
    try {
      const loaded = (isDemo || item.raw_content !== undefined || item.sections !== undefined) ? item : await api.song(item.id);
      setEditingDraft(loaded);
      setEditingSong(undefined);
      setPersonalEditSong(undefined);
      setPersonalOriginalSong(undefined);
      setCreateDraft(undefined);
      setCreateBaselineDraft(undefined);
      setSong(undefined);
      setReaderDraftMode(undefined);
      setReaderDraftSource(undefined);
      setLibraryPlaylistId(undefined);
      setSharedPlaylistId(undefined);
      setCatalogPlaylistId(undefined);
      setView('create');
      changeRoute({ view: 'create', editingDraft: loaded }, '#create');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not open this draft.');
    }
  };
  const openDraftPreview = (readerSong: Song, draftState: SongDraft, baselineDraft: SongDraft | null) => {
    setNotice(undefined);
    setCreateDraft(draftState);
    setCreateBaselineDraft(baselineDraft);
    history.replaceState(
      { ...(history.state ?? {}), view: 'create', editingDraft, createDraft: draftState, createBaselineDraft: baselineDraft },
      '',
      '#create',
    );
    setOriginalSong(readerSong);
    setSong(readerSong);
    setReaderDraftMode('preview');
    setReaderDraftSource(editingDraft);
    setSheetPending(false);
    setView('reader');
    changeRoute({ view: 'reader', song: readerSong, originalSong: readerSong, draftMode: 'preview', draftSource: editingDraft }, '#song');
  };
  const openDraftInReader = async (item: Song) => {
    setNotice(undefined);
    try {
      const loaded = (isDemo || item.raw_content !== undefined || item.sections !== undefined) ? item : await api.song(item.id);
      const readerSong = prepareSavedDraftForReader(loaded);
      setOriginalSong(readerSong);
      setSong(readerSong);
      setReaderDraftMode('draft');
      setReaderDraftSource(loaded);
      setSheetPending(false);
      setView('reader');
      changeRoute({ view: 'reader', song: readerSong, originalSong: readerSong, draftMode: 'draft', draftSource: loaded }, '#song');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Could not open this draft.');
    }
  };
  const openOwnSongEditor = async (item: Song) => {
    // Own-song editing updates the song itself without overwriting the local Create draft.
    // Card summaries omit sections/raw content, so load the full song first when needed.
    setNotice(undefined);
    let current = item;
    if (!isDemo && item.raw_content === undefined && item.sections === undefined) {
      try { current = await api.song(item.id); }
      catch { setNotice('Could not open this song for editing.'); return; }
    }
    setEditingSong(current);
    setEditingDraft(undefined);
    setPersonalEditSong(undefined);
    setPersonalOriginalSong(undefined);
    setCreateDraft(undefined);
    setCreateBaselineDraft(undefined);
    setReaderDraftMode(undefined);
    setReaderDraftSource(undefined);
    setView('create');
    changeRoute({ view: 'create', editingSong: current }, '#create');
  };
  const handleOwnSongSaved = async (saved: Song) => {
    createDirtyRef.current = false;
    songCache.set({ song: saved, personal: undefined, personalLoaded: true });
    setLibrary(current => ({ ...current, songs: [saved, ...current.songs.filter(item => item.id !== saved.id)] }));
    void refresh();
    setEditingSong(undefined);
    setOriginalSong(saved);
    setSong(saved);
    setReaderDraftMode(undefined);
    setReaderDraftSource(undefined);
    setSheetPending(false);
    setView('reader');
    setNotice('Song saved.');
    changeRoute({ view: 'reader', song: saved, originalSong: saved }, '#song', { keepNotice: true });
  };
  const openPersonalEditor = (current: Song) => {
    // The local Create draft is left untouched: personal editing never autosaves over it.
    setNotice(undefined);
    setPersonalEditSong(current);
    setPersonalOriginalSong(originalSong ?? current);
    setEditingDraft(undefined);
    setEditingSong(undefined);
    setCreateDraft(undefined);
    setCreateBaselineDraft(undefined);
    setReaderDraftMode(undefined);
    setReaderDraftSource(undefined);
    setView('create');
    changeRoute({ view: 'create', personalEditSong: current, personalOriginalSong: originalSong ?? current }, '#create');
  };
  const handlePersonalVersionSaved = async (saved: Song) => {
    createDirtyRef.current = false;
    const original = personalOriginalSong ?? saved;
    songCache.setPersonal(saved.id, saved, original);
    setPersonalEditSong(undefined);
    setPersonalOriginalSong(undefined);
    setOriginalSong(original);
    setSong(saved);
    setReaderDraftMode(undefined);
    setReaderDraftSource(undefined);
    setSheetPending(false);
    setView('reader');
    setNotice('Personal version saved.');
    changeRoute({ view: 'reader', song: saved, originalSong: original }, '#song', { keepNotice: true });
  };
  const handleDraftSaved = async (saved: Song) => {
    songCache.set({ song: saved, personal: undefined, personalLoaded: true });
    setLibrary(current => ({ ...current, songs: [saved, ...current.songs.filter(item => item.id !== saved.id)] }));
    void refresh();
  };
  const handleSongCreated = async (created: Song) => {
    createDirtyRef.current = false;
    setEditingDraft(undefined);
    setEditingSong(undefined);
    setPersonalEditSong(undefined);
    setPersonalOriginalSong(undefined);
    setCreateDraft(undefined);
    setCreateBaselineDraft(undefined);
    songCache.set({ song: created, personal: undefined, personalLoaded: true });
    setLibrary(current => ({ ...current, songs: [created, ...current.songs.filter(item => item.id !== created.id)] }));
    void refresh();
    await openSong(created);
  };
  const handleUserSongDeleted = (deleted: Song) => {
    songCache.invalidate(deleted.id);
    setQueue(current => removeSongFromQueue(current, deleted.id));
    setSongHistory(current => removeSongFromHistory(current, deleted.id));
    if (loadCreateSongDraft()?.id === deleted.id) clearCreateSongDraft();
    setLibrary(current => ({
      ...current,
      songs: current.songs.filter(item => item.id !== deleted.id),
      items: current.items.filter(item => item.song_id !== deleted.id),
    }));
    if (editingDraft?.id === deleted.id) setEditingDraft(undefined);
    if (editingSong?.id === deleted.id) setEditingSong(undefined);
    if (song?.id === deleted.id) { setSong(undefined); setOriginalSong(undefined); }
    setNowPlaying(current => current?.song.id === deleted.id ? undefined : current);
    setNotice(`Deleted “${deleted.title || (deleted.status === 'draft' ? 'Untitled draft' : 'song')}”.`);
  };
  const openArtist = (name: string) => { setArtist(name); setView('artist'); changeRoute({ view: 'artist', artist: name }, `#artist=${encodeURIComponent(name)}`); };
  const goHome = () => navigate('home', true);
  const goHomeFromLogo = () => { if (!goHome()) return; setSearchQuery(''); setSearchSession(current => current + 1); };
  const openPlaylist = (playlistId: string) => { setSharedPlaylistId(undefined); setLibraryPlaylistId(playlistId); setView('library'); changeRoute(playlistHistoryState(playlistId), '#library'); };
  const openSharedPlaylist = (shareId: string) => { setLibraryPlaylistId(undefined); setSharedPlaylistId(shareId); setView('library'); changeRoute(sharedPlaylistHistoryState(shareId), `#shared=${encodeURIComponent(shareId)}`); };
  const openCatalogPlaylist = (playlistId: string) => { setCatalogPlaylistId(playlistId); changeRoute(catalogPlaylistHistoryState(playlistId), '#playlist'); };
  const captureDisplayPosition = () => { const sheet = document.querySelector<HTMLElement>('.sheet'); if (!sheet || view !== 'reader') return; const sheetTop = window.scrollY + sheet.getBoundingClientRect().top; pendingReaderPosition.current = captureReaderPosition({ scrollY: window.scrollY, viewportHeight: window.innerHeight, sheetTop, sheetHeight: sheet.scrollHeight }); };
  const changeFont = (script: FontScript, value: SongFont) => { captureDisplayPosition(); setFontPreferences(current => ({ ...current, [script]: value })); saveFontPreference(script, value); };
  const changeHeadingFont = (script: FontScript, value: SongFont) => { captureDisplayPosition(); setFontPreferences(current => ({ ...current, heading: { ...current.heading, [script]: value } })); saveHeadingFont(script, value); };
  const changeDisplaySize = (kind: keyof ReaderDisplayPreferences, value: number) => { captureDisplayPosition(); setDisplayPreferences(current => { const next = { ...current, [kind]: value }; saveReaderDisplayPreferences(next); return next; }); };
  const changeRecommendationDiscovery = (value: number) => setRecommendationDiscovery(Math.max(0, Math.min(100, value)));
  const songScript = song ? fontScriptForSong(song) : 'latin';
  const sessionPending = !sessionSettled && !signedIn;
  const needsAuth = showSignInGate({ demo: isDemo, signedIn, sessionPending, view });
  const signOut = () => { songCache.clear(); chordShapeCache.clear(); if (cognitoEnabled) void clearCognitoSession().catch(() => setNotice('Could not revoke the remote session.')); else window.google?.accounts.id.disableAutoSelect(); setToken(''); setSignedIn(false); setNowPlaying(undefined); setNotice('Signed out.'); };
  const nowPlayingShown = Boolean(nowPlaying) && !sessionPending && !needsAuth && nowPlayingVisible(view, true);
  return <main className={nowPlayingShown ? 'has-now-playing' : undefined}>
    <header className={`app-header${headerHidden ? ' is-scroll-hidden' : ''}`}>
      <div className="brand-lockup"><button className="brand" aria-label="Chords home" onClick={goHomeFromLogo}><span className="brand-icon" aria-hidden="true"/>chords</button><small className="app-version" aria-label={`Version ${packageInfo.version}`}>v{packageInfo.version}</small></div>
      <SearchField className="header-search" id="header-song-search" label="Search songs or artists" placeholder="Search songs" shortcut="/" value={searchQuery} onChange={value => { if (view !== 'home' || catalogPlaylistId) { if (!navigate('home')) return; } setSearchQuery(value); }} clearLabel="Clear search" recent />
      {isDemo && <small className="demo">Demo &#183; saved only on this device</small>}
      <div className="app-header-actions">
        <button className="header-queue" aria-label={`Open queue, ${queue.songs.length} songs`} onClick={openQueue}><QueueFilledIcon /><small>{queue.songs.length}</small></button>
      </div>
    </header>
    {playlistNotice && <div className="playlist-added-notice" role="status">{playlistNotice}</div>}
    {notice && <div className="toast" role="status">{notice}<button aria-label="Dismiss" onClick={clearNotice}>×</button></div>}
    <section className="content">{sessionPending && view !== 'settings' ? <SessionSplash /> : needsAuth ? <AuthGate configured={cognitoEnabled || Boolean(import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID)} ready={googleReady} error={googleError} /> : <>
      <div hidden={view !== 'home'}><SearchScreen key={searchSession} query={searchQuery} onQueryChange={setSearchQuery} openSong={openSong} openArtist={openArtist} addToQueue={addToQueue} playlists={library.playlists} librarySongs={library.songs.filter(item => item.status !== 'draft')} libraryItems={library.items} history={songHistory} recommendationDiscovery={recommendationDiscovery} recommendationsReady={isDemo || (libraryReady && preferencesReady)} homeVisible={view === 'home'} homeVisit={navigationSerial} refreshLibrary={refresh} onError={setNotice} selectedPlaylistId={catalogPlaylistId} openPlaylist={openCatalogPlaylist} closePlaylist={() => history.back()}/></div>
      <div hidden={view !== 'library'}><LibraryScreen data={library} refresh={refresh} openSong={openSong} openDraft={openDraft} openDraftInReader={openDraftInReader} openArtist={openArtist} addToQueue={addToQueue} onDeleteSong={handleUserSongDeleted} onEditSong={openOwnSongEditor} onCreateSong={() => navigate('create')} selectedPlaylistId={libraryPlaylistId} sharedPlaylistId={sharedPlaylistId} openPlaylist={openPlaylist} openSharedPlaylist={openSharedPlaylist} closePlaylist={() => history.back()}/></div>
      {view === 'create' && <CreateSongScreen key={personalEditSong ? `personal:${personalEditSong.id}` : editingSong ? `edit:${editingSong.id}:${editingSong.updated_at ?? ''}` : editingDraft ? `draft:${editingDraft.id}:${editingDraft.updated_at ?? ''}` : 'create-new'} signedIn={signedIn} displayPreferences={displayPreferences} initialSong={personalEditSong ?? editingSong ?? editingDraft} editingSong={editingSong} personalVersionOf={personalEditSong} initialDraft={createDraft} initialSavedDraft={createBaselineDraft} savedArtists={library.artists ?? []} librarySongs={library.songs} onSongCreated={personalEditSong ? handlePersonalVersionSaved : editingSong ? handleOwnSongSaved : handleSongCreated} onDraftSaved={handleDraftSaved} onOpenInReader={openDraftPreview} onSignIn={() => { createDirtyRef.current = false; navigate('home'); }} onDirtyChange={setCreateDirty}/>}
      {view === 'reader' && song && originalSong && <SongPage key={songReaderKey(originalSong)} song={song} originalSong={originalSong} draftMode={readerDraftMode} onEditDraft={readerDraftMode === 'preview' ? () => history.back() : (readerDraftMode === 'draft' || song.status === 'draft') ? () => void openDraft(readerDraftSource ?? song) : undefined} onEditSong={openOwnSongEditor} onEditPersonalVersion={openPersonalEditor} sheetPending={sheetPending} history={songHistory} recommendationDiscovery={recommendationDiscovery} onSavePersonal={async edited => { const saved = await api.savePersonalSong(edited.id, edited); songCache.setPersonal(edited.id, saved, originalSong); preserveScrollOnSongUpdate.current = true; setSong(saved); history.replaceState({ ...(history.state ?? {}), view: 'reader', song: saved, originalSong }, '', '#song'); }} onRestoreOriginal={async () => { await api.restoreOriginalSong(song.id); songCache.setPersonal(song.id, undefined, originalSong); preserveScrollOnSongUpdate.current = true; setSong(originalSong); history.replaceState({ ...(history.state ?? {}), view: 'reader', song: originalSong, originalSong }, '', '#song'); }} onSubmitCorrection={async edited => { await api.submitSongCorrection(edited.id, edited); }} library={library} songFont={fontPreferences[songScript]} headingFont={fontPreferences.heading[songScript]} displayPreferences={displayPreferences} onLyricsSize={value => changeDisplaySize('lyrics', value)} queue={queue} onBack={() => history.back()} onSong={openSong} onArtist={openArtist} onAddToQueue={addToQueue} onQueueMove={openQueueIndex} onQueueHistory={openQueueHistoryIndex} onQueueAddFromHistory={addHistoryToQueue} onQueueRemove={removeQueueIndex} onQueueReorder={(from, to) => setQueue(current => reorderQueuedSong(current, from, to))} onQueueClear={() => setQueue(current => clearQueue(current))} onRefresh={refresh} onError={setNotice}/>} {artist && <div hidden={view !== 'artist'}><ArtistScreen artist={artist} onBack={() => history.back()} openSong={openSong} openArtist={openArtist} addToQueue={addToQueue} playlists={library.playlists} savedArtists={library.artists ?? []} refreshLibrary={refresh} onError={setNotice}/></div>} {view === 'tuner' && <TunerScreen/>}
      {view === 'settings' && <SettingsScreen accent={accent} onAccent={setAccent} signedIn={signedIn} fontPreferences={fontPreferences} displayPreferences={displayPreferences} recommendationDiscovery={recommendationDiscovery} history={songHistory} onClearHistory={() => setSongHistory([])} onSong={item => openSong(item)} onFont={changeFont} onHeadingFont={changeHeadingFont} onDisplaySize={changeDisplaySize} onRecommendationDiscovery={changeRecommendationDiscovery} onSignOut={signOut}/>}</>}
    </section>
    {queueOpen && <QueueSheet queue={queue} move={index => closeQueue(() => openQueueIndex(index))} restore={index => closeQueue(() => openQueueHistoryIndex(index))} remove={removeQueueIndex} reorder={(from, to) => setQueue(current => reorderQueuedSong(current, from, to))} addFromHistory={addHistoryToQueue} clear={() => setQueue(current => clearQueue(current))} close={() => closeQueue()}/>}
    {nowPlayingShown && nowPlaying && <NowPlaying song={nowPlaying.song} onOpen={openNowPlaying}/>}
    {view === 'reader' && <button type="button" className="reader-home-fab" aria-label="Home" onClick={goHome}><span aria-hidden="true">⌂</span></button>}
    <Navigation active={view} navigate={navigate} version={packageInfo.version} onHome={goHomeFromLogo} signedIn={signedIn} onOptions={() => navigate('settings')} onSignOut={signOut}/>
  </main>;
}
function SessionSplash() { return <div className="session-splash" role="status" aria-label="Opening Chords"><span className="brand-icon" aria-hidden="true" /></div>; }
function AuthGate({ configured, ready, error }: { configured: boolean; ready: boolean; error?: string }) { const button = useRef<HTMLDivElement>(null); const [signInError, setSignInError] = useState<string>(); useEffect(() => { if (!cognitoEnabled && configured && ready && button.current && window.google) window.google.accounts.id.renderButton(button.current, { theme: 'outline', size: 'large', text: 'continue_with', shape: 'pill', width: 280 }); }, [configured, ready]); return <div className="auth-gate"><p>YOUR MUSIC, EVERYWHERE</p><h1>Sign in to<br/>start playing.</h1><span>{configured ? 'Chords uses Google only to securely access your saved library.' : 'Add the public API URL and Google client ID to .env.local to connect your library.'}</span>{(error || signInError) && <div className="auth-error" role="alert">{error || signInError}</div>}{configured && (cognitoEnabled ? <button type="button" className="google-sign-in" disabled={!ready} onClick={() => void startCognitoSignIn().catch(() => setSignInError('Could not start sign-in. Please try again.'))}><img src={googleSignInButton} alt="Sign in with Google" width="180" height="40"/></button> : <div ref={button}/>)}</div>; }
function accountFonts(fonts: FontPreferences) { return { hebrew: fonts.hebrew, latin: fonts.latin, headingHebrew: fonts.heading.hebrew, headingLatin: fonts.heading.latin }; }
function Navigation({ active, navigate, version, onHome, signedIn, onOptions, onSignOut }: { active: View; navigate: (view: View) => void; version: string; onHome: () => void; signedIn: boolean; onOptions: () => void; onSignOut: () => void }) { return <nav className="nav"><button type="button" className="nav-brand" aria-label="Chords home" onClick={onHome}><span className="brand-icon" aria-hidden="true" />chords<small className="app-version" aria-label={`Version ${version}`}>v{version}</small></button>{([['home',<SearchIcon />,'Home'],['library','♫','Library'],['create',<CreateIcon />,'Create'],['tuner',null,'Tuner']] as const).map(([view, icon, label]) => <button key={view} className={`${view === 'create' ? 'nav-item-create ' : ''}${active === view ? 'active' : ''}`.trim()} onClick={() => navigate(view)}><b>{view === 'tuner' ? <TuningForkIcon /> : icon}</b><span>{label}</span></button>)}<AccountMenu signedIn={signedIn} onOptions={onOptions} onSignOut={onSignOut}/></nav>; }
if (import.meta.env.PROD && 'serviceWorker' in navigator) window.addEventListener('load', () => void navigator.serviceWorker.register(`${import.meta.env.BASE_URL}sw.js`));
createRoot(document.getElementById('root')!).render(<App/>);
