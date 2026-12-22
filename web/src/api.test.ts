import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const response = (body: unknown, status = 200) => new Response(status === 204 ? null : JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });
let api: typeof import('./api').api;
let isDemo: typeof import('./api').isDemo;
beforeEach(async () => { vi.stubEnv('VITE_AWS_API_BASE_URL', 'https://api.example'); vi.stubEnv('VITE_GOOGLE_WEB_CLIENT_ID', 'test-client'); vi.resetModules(); ({ api, isDemo } = await import('./api')); });
afterEach(() => { vi.unstubAllEnvs(); vi.unstubAllGlobals(); vi.restoreAllMocks(); });
describe('AWS API contracts', () => {
  it('loads and saves account preferences through authenticated endpoints', async () => {
    const preferences = { fonts: { hebrew: 'open-sans', latin: 'inter' }, display: { lyrics: 18, chords: 21 } };
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ preferences })).mockResolvedValueOnce(response({ preferences }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.preferences()).resolves.toEqual({ preferences });
    await expect(api.savePreferences(preferences)).resolves.toEqual({ preferences });
    expect(fetchMock.mock.calls.map(([url, init]) => [url, init?.method])).toEqual([
      ['https://api.example/preferences', undefined], ['https://api.example/preferences', 'PUT'],
    ]);
    expect(JSON.parse(fetchMock.mock.calls[1][1].body)).toEqual(preferences);
  });
  it('saves the familiar-to-discovery preference with account settings', async () => {
    const preferences = { fonts: { hebrew: 'cousine', latin: 'inter' }, display: { lyrics: 15, chords: 15 }, recommendations: { discovery: 80 } };
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ preferences }));
    vi.stubGlobal('fetch', fetchMock);
    await api.savePreferences(preferences);
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual(preferences);
  });
  it('requests chord shapes for the selected instrument and tuning', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ shapes: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await api.shapes('C', 'Standard', 'https://tabs.ultimate-guitar.com/tab/artist/song-ukulele-12', 'ukulele');
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.example/chord-shapes?chord_name=C&tuning=Standard&source_url=https%3A%2F%2Ftabs.ultimate-guitar.com%2Ftab%2Fartist%2Fsong-ukulele-12&instrument=ukulele');
  });
  it('normalizes half-diminished and variant chord names when querying chord shapes', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ shapes: [] }))
      .mockResolvedValueOnce(response({ shapes: [] }))
      .mockResolvedValueOnce(response({ shapes: [] }));
    vi.stubGlobal('fetch', fetchMock);
    await api.shapes('F#m7-5', 'Standard', undefined, 'guitar');
    await api.shapes('F#ø7', 'Standard', undefined, 'guitar');
    await api.shapes('C°7', 'Standard', undefined, 'guitar');
    expect(fetchMock.mock.calls[0][0]).toBe('https://api.example/chord-shapes?chord_name=F%23m7b5&tuning=Standard&instrument=guitar');
    expect(fetchMock.mock.calls[1][0]).toBe('https://api.example/chord-shapes?chord_name=F%23m7b5&tuning=Standard&instrument=guitar');
    expect(fetchMock.mock.calls[2][0]).toBe('https://api.example/chord-shapes?chord_name=Cdim7&tuning=Standard&instrument=guitar');
  });
  it('restores a valid token across browser sessions and clears it on sign-out', async () => {
    const saved = new Map<string, string>();
    const local = { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value), removeItem: (key: string) => saved.delete(key) };
    vi.stubGlobal('localStorage', local);
    const credential = `header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`;
    vi.resetModules();
    const { setToken } = await import('./api');
    setToken(credential);
    expect(saved.get('chords.id-token')).toBe(credential);
    vi.resetModules();
    const reopened = await import('./api');
    expect(reopened.getToken()).toBe(credential);
    reopened.setToken('');
    expect(saved.has('chords.id-token')).toBe(false);
  });
  it('saves and removes canonical artists through the authenticated artist routes', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ key: 'artist-key', name: 'Artist' })).mockResolvedValueOnce(response(null, 204));
    vi.stubGlobal('fetch', fetchMock);
    await api.saveArtist('artist key', 'Artist');
    await api.removeSavedArtist('artist key');
    expect(fetchMock.mock.calls[0][0]).toContain('/artists/artist%20key/saved');
    expect(fetchMock.mock.calls[0][1]).toMatchObject({ method: 'PUT', body: JSON.stringify({ name: 'Artist' }) });
    expect(fetchMock.mock.calls[1][1]).toMatchObject({ method: 'DELETE' });
  });
  it('keeps demo artist saves in browser-local library data', async () => {
    const values = new Map<string, string>();
    vi.stubEnv('VITE_AWS_API_BASE_URL', '');
    vi.stubEnv('VITE_GOOGLE_WEB_CLIENT_ID', '');
    vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) });
    vi.resetModules();
    const demoApi = (await import('./api')).api;
    await demoApi.saveArtist('artist-key', 'Artist');
    expect((await demoApi.library()).artists).toEqual([{ key: 'artist-key', name: 'Artist' }]);
    await demoApi.removeSavedArtist('artist-key');
    expect((await demoApi.library()).artists).toEqual([]);
    expect(values.has('chords.demo.library')).toBe(true);
  });
  it('offers varied demo songs and opens the selected song without network access', async () => {
    vi.stubEnv('VITE_AWS_API_BASE_URL', '');
    vi.stubEnv('VITE_GOOGLE_WEB_CLIENT_ID', '');
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.resetModules();
    const demoApi = (await import('./api')).api;
    const results = (await demoApi.search('')).results;
    expect(results.length).toBeGreaterThan(4);
    expect(new Set(results.map(song => song.artist)).size).toBeGreaterThan(1);
    expect(new Set(results.map(song => song.tonality)).size).toBeGreaterThan(1);
    const selected = results.find(song => song.id === 'demo-tide')!;
    expect((await demoApi.song(selected.id)).title).toBe(selected.title);
    expect((await demoApi.search('Paper Moons')).results).toHaveLength(3);
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('discards an expired saved token before making API requests', async () => {
    const saved = new Map([['chords.id-token', `header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) - 1 }))}.signature`]]);
    vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value), removeItem: (key: string) => saved.delete(key) });
    vi.resetModules();
    const reopened = await import('./api');
    expect(reopened.getToken()).toBe('');
    expect(saved.has('chords.id-token')).toBe(false);
  });
  it('refreshes an authenticated session and retries the interrupted request once', async () => {
    const credential = `header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`;
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(response({ message: 'expired' }, 401))
      .mockResolvedValueOnce(response({ playlists: [], items: [], songs: [] }));
    vi.stubGlobal('fetch', fetchMock);
    const { setSessionRefresher, setToken } = await import('./api');
    const refresh = vi.fn().mockResolvedValue(credential);
    setToken('old-token');
    setSessionRefresher(refresh);

    await expect(api.library()).resolves.toEqual({ playlists: [], items: [], songs: [] });
    expect(refresh).toHaveBeenCalledOnce();
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(fetchMock.mock.calls[1][1].headers.Authorization).toBe(`Bearer ${credential}`);
  });
  it('expires the session only after credential refresh cannot recover it', async () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal('window', { dispatchEvent });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ message: 'expired' }, 401)));
    const { getToken, setSessionRefresher, setToken } = await import('./api');
    setToken('old-token');
    setSessionRefresher(vi.fn().mockResolvedValue(undefined));

    await expect(api.library()).rejects.toThrow('Your session expired. Please sign in again.');
    expect(getToken()).toBe('');
    expect(dispatchEvent).toHaveBeenCalledOnce();
  });
  it('expires a cover request session when credential refresh throws', async () => {
    const dispatchEvent = vi.fn();
    vi.stubGlobal('window', { dispatchEvent });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ message: 'expired' }, 401)));
    const { getToken, setSessionRefresher, setToken } = await import('./api');
    setToken('old-token');
    setSessionRefresher(vi.fn().mockRejectedValue(new Error('identity provider unavailable')));

    await expect(api.playlistCover('mine', 'v1')).rejects.toThrow('Your session expired. Please sign in again.');
    expect(getToken()).toBe('');
    expect(dispatchEvent).toHaveBeenCalledOnce();
  });
  it('expires a cover request session when the refreshed credential still gets a 401', async () => {
    const dispatchEvent = vi.fn();
    const credential = `header.${btoa(JSON.stringify({ exp: Math.floor(Date.now() / 1000) + 3600 }))}.signature`;
    vi.stubGlobal('window', { dispatchEvent });
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ message: 'expired' }, 401)));
    const { getToken, setSessionRefresher, setToken } = await import('./api');
    setToken('old-token');
    setSessionRefresher(vi.fn().mockResolvedValue(credential));

    await expect(api.playlistCover('mine', 'v1')).rejects.toThrow('Your session expired. Please sign in again.');
    expect(getToken()).toBe('');
    expect(dispatchEvent).toHaveBeenCalledOnce();
  });
  it('searches AWS when both public build values are configured', async () => {
    const awsResult = { id: 'aws-song', title: 'AWS result', artist: 'Catalog artist' };
    const fetchMock = vi.fn().mockResolvedValue(response({ results: [awsResult], next_token: 'next-page' }));
    vi.stubGlobal('fetch', fetchMock);

    expect(isDemo).toBe(false);
    await expect(api.search('catalog', 2, 'previous-page')).resolves.toEqual({ results: [{ ...awsResult, search_source: 'catalog' }], next_token: 'next-page' });
    expect(fetchMock).toHaveBeenCalledWith('https://api.example/songs/search', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ query: 'catalog', page: 2, next_token: 'previous-page', limit: 20 });
  });
  it('loads merged artist pages with an opaque cursor and normalizes source labels', async () => {
    const page = { artist: { key: 'artist-key', name: 'Artist', aliases: ['The Artist'] }, results: [
      { id: 4, title: 'UG song', artist: 'The Artist', source: 'ug', source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-4' },
      { id: '4', title: 'Catalog song', artist: 'Artist', source: 'catalog', source_attributions: ['catalog', 'ug', 'tab4u'] },
    ], next_token: 'opaque-next', partial: true, sources: { catalog: { status: 'ok' }, ug: { status: 'ok' }, tab4u: { status: 'unavailable' } } };
    const fetchMock = vi.fn().mockResolvedValue(response(page));
    vi.stubGlobal('fetch', fetchMock);

    await expect(api.artistSongs('The Artist/Live', 'opaque previous')).resolves.toMatchObject({
      artist: page.artist, next_token: 'opaque-next', partial: true,
      results: [
        { id: '4', search_source: 'ultimate-guitar', source_url: page.results[0].source_url },
        { id: '4', search_source: 'catalog', source_attributions: ['catalog', 'ultimate-guitar', 'tab4u'] },
      ],
    });
    expect(fetchMock).toHaveBeenCalledWith(expect.stringContaining('/artists/The%20Artist%2FLive/songs?'), expect.any(Object));
    const url = new URL(fetchMock.mock.calls[0][0]);
    expect(url.searchParams.get('artist_name')).toBe('The Artist/Live');
    expect(url.searchParams.get('next_token')).toBe('opaque previous');
    expect(url.searchParams.get('limit')).toBe('20');
  });
  it('uses the collector search mode only when the backend confirms its UG source', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ source: 'ug', results: [{ id: 12, title: 'Live tab', artist: 'UG artist' }], hasMore: true }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.searchUg('live', 3)).resolves.toEqual({ results: [{ id: '12', title: 'Live tab', artist: 'UG artist', search_source: 'ultimate-guitar' }], hasMore: true });
    expect(fetchMock).toHaveBeenCalledWith('https://api.example/songs/search', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ query: 'live', page: 3, ug_only: true });
  });
  it('does not treat an old catalog response as a collector response', async () => {
    vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ results: [] })));
    await expect(api.searchUg('live')).rejects.toThrow('Ultimate Guitar results are temporarily unavailable.');
  });
  it('uses the experimental Tab4U server-side search mode', async () => {
    const result = { id: '241', title: 'אקדח', artist: 'אביתר בנאי', source_url: 'https://www.tab4u.com/tabs/songs/241_song.html' };
    const fetchMock = vi.fn().mockResolvedValue(response({ source: 'tab4u', results: [result] }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.searchTab4u('אקדח')).resolves.toEqual({ results: [{ ...result, search_source: 'tab4u' }] });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ query: 'אקדח', tab4u_only: true });
  });
  it('fetches a selected Tab4U result as a parsed reader song', async () => {
    const song = { id: '241', title: 'אקדח', artist: 'אביתר בנאי', sections: [] };
    const fetchMock = vi.fn().mockResolvedValue(response({ source: 'tab4u', song }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.songFromTab4u('https://www.tab4u.com/tabs/songs/241_song.html')).resolves.toEqual({ ...song, id: '241', search_source: 'tab4u' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ song_url: 'https://www.tab4u.com/tabs/songs/241_song.html', tab4u_collect: true });
  });
  it('collects a selected Ultimate Guitar tab through the existing ingest route', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response({ song: { id: 'cached', title: 'Song', artist: 'Artist' } }));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.songFromSource('https://tabs.ultimate-guitar.com/tab/a', 7)).resolves.toMatchObject({ id: 'cached' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ tab_url: 'https://tabs.ultimate-guitar.com/tab/a', votes: 7, collect: true });
  });
  it('unwraps GET song envelope', async () => { vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ song: { id: 'abc', title: 'Song', artist: 'Artist' } }))); expect(await api.song('abc')).toMatchObject({ id: 'abc', title: 'Song' }); });
  it('loads, saves, and restores the signed-in personal song version', async () => { const song = { id: 'abc', title: 'My title', artist: 'Artist', raw_content: 'C' }; const fetchMock = vi.fn().mockResolvedValueOnce(response({ song })).mockResolvedValueOnce(response({ song })).mockResolvedValueOnce(new Response(null, { status: 204 })); vi.stubGlobal('fetch', fetchMock); await expect(api.personalSong('abc')).resolves.toEqual(song); await expect(api.savePersonalSong('abc', song)).resolves.toEqual(song); await api.restoreOriginalSong('abc'); expect(fetchMock.mock.calls.map(call => call[1]?.method ?? 'GET')).toEqual(['GET', 'PUT', 'DELETE']); });
  it('submits a personal song version as a correction proposal', async () => { const song = { id: 'abc', title: 'Song', artist: 'Artist' }; const fetchMock = vi.fn().mockResolvedValue(response({ correction_id: 'proposal', status: 'PENDING' })); vi.stubGlobal('fetch', fetchMock); await expect(api.submitSongCorrection('abc', song)).resolves.toMatchObject({ status: 'PENDING' }); expect(fetchMock).toHaveBeenCalledWith('https://api.example/songs/abc/corrections', expect.objectContaining({ method: 'POST', body: JSON.stringify({ song }) })); });
  it('creates a user-owned song through POST /songs', async () => {
    const input = { title: 'New Song', artist: 'Me', tonality: 'Am', sections: [{ name: 'Verse', lines: [{ type: 'lyrics' as const, text: 'Hello' }] }] };
    const created = { ...input, id: 'user-1', user_owned: true };
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ song: created }, 201));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.createSong(input)).resolves.toEqual(created);
    expect(fetchMock).toHaveBeenCalledWith('https://api.example/songs', expect.objectContaining({ method: 'POST', body: JSON.stringify({ song: input }) }));
  });
  it('saves created demo songs locally in the demo library and opens them without network calls', async () => {
    const values = new Map<string, string>();
    vi.unstubAllEnvs();
    const fetchMock = vi.fn();
    vi.stubGlobal('fetch', fetchMock);
    vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) });
    vi.resetModules();
    const demo = (await import('./api')).api;
    const created = await demo.createSong({ title: 'Local Song', artist: 'Me', sections: [{ name: 'Verse', lines: [{ type: 'lyrics', text: 'Demo line' }] }] });
    expect(created.id).toMatch(/^user-/);
    expect(created.user_owned).toBe(true);
    expect((await demo.library()).songs.some((song: { id: string }) => song.id === created.id)).toBe(true);
    expect((await demo.song(created.id)).title).toBe('Local Song');
    expect(fetchMock).not.toHaveBeenCalled();
  });
  it('keeps personal song edits and restoration in demo browser storage', async () => { const values = new Map<string, string>(); vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) }); vi.unstubAllEnvs(); vi.resetModules(); const demo = (await import('./api')).api; const song = { id: 'mine', title: 'My version', artist: 'Artist' }; await demo.savePersonalSong(song.id, song); await expect(demo.personalSong(song.id)).resolves.toEqual(song); await demo.restoreOriginalSong(song.id); await expect(demo.personalSong(song.id)).resolves.toBeUndefined(); expect(values.has('chords.demo.personalSongs')).toBe(true); });
  it('reads curated playlists without using personal library routes', async () => { const fetchMock = vi.fn().mockResolvedValue(response({ playlists: [{ id: 'decades', name: 'Decades' }] })); vi.stubGlobal('fetch', fetchMock); await expect(api.catalogPlaylists()).resolves.toEqual({ playlists: [{ id: 'decades', name: 'Decades' }] }); expect(fetchMock).toHaveBeenCalledWith('https://api.example/catalog/playlists', expect.any(Object)); });
  it('encodes curated playlist ids in detail query parameters', async () => { const fetchMock = vi.fn().mockResolvedValue(response({ playlist: { id: 'Top / songs', name: 'Top songs' }, songs: [] })); vi.stubGlobal('fetch', fetchMock); await api.catalogPlaylist('Top / songs'); expect(fetchMock).toHaveBeenCalledWith('https://api.example/catalog/playlist?playlist_id=Top+%2F+songs', expect.any(Object)); });
  it('passes pagination tokens and cancellation through curated playlist requests', async () => { const fetchMock = vi.fn().mockResolvedValue(response({ playlist: { id: 'mix', name: 'Mix' }, songs: [] })); vi.stubGlobal('fetch', fetchMock); const controller = new AbortController(); await api.catalogPlaylist('mix', 'next page', controller.signal); expect(fetchMock).toHaveBeenCalledWith('https://api.example/catalog/playlist?playlist_id=mix&next_token=next+page', expect.objectContaining({ signal: controller.signal })); });
  it('preserves authorization status for shared playlist access changes', async () => { vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response({ message: 'Access revoked' }, 403))); await expect(api.sharedPlaylist('share-id')).rejects.toMatchObject({ name: 'ApiError', status: 403 }); });
  it('saves and removes a shared playlist reference through the library endpoints', async () => {
    const fetchMock = vi.fn().mockResolvedValueOnce(response({ saved: true }, 201)).mockResolvedValueOnce(response(undefined, 204));
    vi.stubGlobal('fetch', fetchMock);
    await expect(api.saveSharedPlaylist('share / id')).resolves.toEqual({ saved: true });
    await api.removeSavedPlaylist('share / id');
    expect(fetchMock).toHaveBeenNthCalledWith(1, 'https://api.example/library/saved-playlists', expect.objectContaining({ method: 'POST' }));
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ share_id: 'share / id' });
    expect(fetchMock).toHaveBeenNthCalledWith(2, 'https://api.example/library/saved-playlists/share%20%2F%20id', expect.objectContaining({ method: 'DELETE' }));
  });
  it('accepts successful empty playlist item responses', async () => { vi.stubGlobal('fetch', vi.fn().mockResolvedValue(response(undefined, 204))); await expect(api.addSong('liked', 'abc')).resolves.toBeUndefined(); await expect(api.removeSong('liked', 'abc')).resolves.toBeUndefined(); });
  it('defers Tab4U catalog registration until a library action', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(undefined, 204));
    vi.stubGlobal('fetch', fetchMock);
    await api.addSong('liked', 'catalog-id', { id: 'catalog-id', title: 'Song', artist: 'Artist', source_url: 'https://www.tab4u.com/tabs/songs/9_song.html', search_source: 'tab4u' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ song: { title: 'Song', artist: 'Artist', source_url: 'https://www.tab4u.com/tabs/songs/9_song.html', search_source: 'tab4u' } });
  });
  it('registers an Ultimate Guitar artist result from its source stub on a library action', async () => {
    const fetchMock = vi.fn().mockResolvedValue(response(undefined, 204));
    vi.stubGlobal('fetch', fetchMock);
    await api.addSong('liked', 'provider-hash', { id: 'provider-hash', title: 'Song', artist: 'Artist', source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-123', search_source: 'ultimate-guitar' });
    expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ song: { title: 'Song', artist: 'Artist', source_url: 'https://tabs.ultimate-guitar.com/tab/artist/song-123', search_source: 'ultimate-guitar' } });
    expect(fetchMock.mock.calls[0][0]).toContain('/playlists/liked/songs/provider-hash');
  });
  it('deletes a playlist through its playlist endpoint', async () => { const fetchMock = vi.fn().mockResolvedValue(response(undefined, 204)); vi.stubGlobal('fetch', fetchMock); await expect(api.deletePlaylist('road-trip')).resolves.toBeUndefined(); expect(fetchMock).toHaveBeenCalledWith('https://api.example/playlists/road-trip', expect.objectContaining({ method: 'DELETE' })); });
  it('writes complete playlist order with its revision', async () => { const fetchMock = vi.fn().mockResolvedValue(response({ id: 'road-trip', revision: 3 })); vi.stubGlobal('fetch', fetchMock); await api.reorderPlaylist('road-trip', ['two', 'one'], 2); expect(fetchMock).toHaveBeenCalledWith('https://api.example/playlists/road-trip/order', expect.objectContaining({ method: 'PUT', body: JSON.stringify({ song_ids: ['two', 'one'], revision: 2 }) })); });
  it('persists demo ordering locally without calling the backend', async () => { const values = new Map<string, string>(); vi.unstubAllEnvs(); vi.stubGlobal('localStorage', { getItem: (key: string) => values.get(key) ?? null, setItem: (key: string, value: string) => values.set(key, value), removeItem: (key: string) => values.delete(key) }); values.set('chords.demo.library', JSON.stringify({ playlists: [{ id: 'set', name: 'Set', kind: 'user', revision: 1 }], items: [{ playlist_id: 'set', song_id: 'one' }, { playlist_id: 'set', song_id: 'two' }], songs: [] })); vi.resetModules(); const demo = (await import('./api')).api; await demo.reorderPlaylist('set', ['two', 'one'], 1); expect(JSON.parse(values.get('chords.demo.library')!).items.map((item: { song_id: string }) => item.song_id)).toEqual(['one', 'two']); expect(JSON.parse(values.get('chords.demo.library')!).items.map((item: { order: number }) => item.order)).toEqual([1, 0]); });
  it('sends the reserved liked playlist payload', async () => { const fetchMock = vi.fn().mockResolvedValue(response({ id: 'liked', name: 'Liked Songs', kind: 'liked' })); vi.stubGlobal('fetch', fetchMock); await api.createPlaylist('Liked Songs', 'liked'); expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toMatchObject({ id: 'liked', name: 'Liked Songs', kind: 'liked' }); });
  it('sends playlist description changes as partial playlist metadata', async () => { const fetchMock = vi.fn().mockResolvedValue(response({ id: 'road-trip', name: 'Road trip', description: 'Windows down', kind: 'user' })); vi.stubGlobal('fetch', fetchMock); await api.updatePlaylist('road-trip', { description: 'Windows down' }); expect(fetchMock).toHaveBeenCalledWith('https://api.example/playlists/road-trip', expect.objectContaining({ method: 'PATCH' })); expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ description: 'Windows down' }); });
  it('uploads custom playlist covers through the authenticated private endpoint', async () => { const fetchMock = vi.fn().mockResolvedValue(response({ id: 'road-trip', name: 'Road trip', kind: 'user', cover_content_type: 'image/png' })); vi.stubGlobal('fetch', fetchMock); await api.uploadPlaylistCover('road trip', 'image/png', 'iVBOR'); expect(fetchMock).toHaveBeenCalledWith('https://api.example/playlists/road%20trip/cover', expect.objectContaining({ method: 'PUT' })); expect(JSON.parse(fetchMock.mock.calls[0][1].body)).toEqual({ content_type: 'image/png', data: 'iVBOR' }); });
  it('reloads a custom cover when its revision changes while deduplicating the same revision', async () => { const fetchMock = vi.fn().mockImplementation(async () => new Response('cover', { headers: { 'Content-Type': 'image/png' } })); vi.stubGlobal('fetch', fetchMock); await Promise.all([api.playlistCover('mine', 'v1'), api.playlistCover('mine', 'v1')]); expect(fetchMock).toHaveBeenCalledOnce(); await api.playlistCover('mine', 'v2'); expect(fetchMock).toHaveBeenCalledTimes(2); });
  it('keeps demo cover uploads and removal browser-local with a changing revision', async () => { const saved = new Map<string, string>(); vi.unstubAllEnvs(); vi.stubGlobal('localStorage', { getItem: (key: string) => saved.get(key) ?? null, setItem: (key: string, value: string) => saved.set(key, value), removeItem: (key: string) => saved.delete(key) }); saved.set('chords.demo.library', JSON.stringify({ playlists: [{ id: 'mine', name: 'Mine', kind: 'user' }], items: [], songs: [] })); vi.resetModules(); const demo = (await import('./api')).api; const uploaded = await demo.uploadPlaylistCover('mine', 'image/png', 'iVBOR'); expect(uploaded.cover_revision).toBeTruthy(); await demo.removePlaylistCover('mine'); expect(JSON.parse(saved.get('chords.demo.library')!).playlists[0].cover_content_type).toBeUndefined(); });
});
