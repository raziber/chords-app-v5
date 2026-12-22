import { canonicalChordShapeName } from './music';
import type { AccountPreferences, ArtistSongsResponse, CatalogPlaylist, CreateSongInput, Instrument, Playlist, PlaylistItem, SavedArtist, Song, Tab4uResult } from './types';
const base = import.meta.env.VITE_AWS_API_BASE_URL?.replace(/\/$/, '');
export const isDemo = !base || !(import.meta.env.VITE_GOOGLE_WEB_CLIENT_ID || (import.meta.env.VITE_COGNITO_ISSUER && import.meta.env.VITE_COGNITO_CLIENT_ID));
const key = 'chords.id-token';
const storage = typeof localStorage === 'undefined' ? undefined : localStorage;
function usableToken(value: string): boolean {
  try {
    const encoded = value.split('.')[1].replace(/-/g, '+').replace(/_/g, '/');
    const payload = JSON.parse(atob(encoded.padEnd(Math.ceil(encoded.length / 4) * 4, '=')));
    return typeof payload.exp === 'number' && payload.exp * 1000 > Date.now() + 30_000;
  } catch { return false; }
}
const previousToken = typeof sessionStorage === 'undefined' ? '' : sessionStorage.getItem(key) || '';
let token = storage?.getItem(key) || previousToken;
if (!usableToken(token)) token = '';
if (token) storage?.setItem(key, token); else storage?.removeItem(key);
if (typeof sessionStorage !== 'undefined') sessionStorage.removeItem(key);
export function getToken() { return token; }
export function setToken(value: string) { token = value; if (value) storage?.setItem(key, value); else storage?.removeItem(key); }
type SessionRefresher = () => Promise<string | undefined>;
let sessionRefresher: SessionRefresher | undefined;
let refreshInFlight: Promise<string | undefined> | undefined;

/** Connects API authentication recovery to the browser identity provider. */
export function setSessionRefresher(refresher?: SessionRefresher) { sessionRefresher = refresher; }

async function refreshSession() {
  if (!sessionRefresher) return undefined;
  refreshInFlight ??= sessionRefresher().finally(() => { refreshInFlight = undefined; });
  return refreshInFlight;
}

async function request<T>(path: string, init: RequestInit = {}, mayRefresh = true): Promise<T> {
  if (!base) throw new Error('Demo mode');
  let response: Response;
  try { response = await fetch(`${base}${path}`, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...init.headers } }); }
  catch (error) { if (error instanceof TypeError) throw new Error('The request could not reach the API. Check your connection and API CORS configuration, then try again.'); throw error; }
  if (!response.ok) {
    if (response.status === 401) {
      if (mayRefresh) {
        try {
          const credential = await refreshSession();
          if (credential && usableToken(credential)) {
            setToken(credential);
            return request<T>(path, init, false);
          }
        } catch { /* The shared expired-session path below handles refresh failures. */ }
      }
      setToken('');
      if (typeof window !== 'undefined') window.dispatchEvent(new Event('chords:session-expired'));
      throw new Error('Your session expired. Please sign in again.');
    }
    throw new ApiError(response.status, await response.text() || 'Request failed');
  }
  return response.status === 204 ? undefined as T : response.json();
}
/** Carries the HTTP status so callers can respond to access changes without parsing server text. */
export class ApiError extends Error {
  constructor(readonly status: number, message: string) { super(message); this.name = 'ApiError'; }
}
const coverRequests = new Map<string, Promise<Blob>>();
async function requestCover(path: string, mayRefresh = true): Promise<Blob> {
  if (!base) throw new Error('Demo mode');
  let response: Response;
  try { response = await fetch(`${base}${path}`, { headers: { Authorization: `Bearer ${token}` } }); }
  catch (error) { if (error instanceof TypeError) throw new Error('The request could not reach the API. Check your connection and API CORS configuration, then try again.'); throw error; }
  if (!response.ok) {
    if (response.status === 401 && mayRefresh) {
      try {
        const credential = await refreshSession();
        if (credential && usableToken(credential)) { setToken(credential); return requestCover(path, false); }
      } catch { /* The shared expired-session path below handles refresh failures. */ }
    }
    if (response.status === 401) { setToken(''); if (typeof window !== 'undefined') window.dispatchEvent(new Event('chords:session-expired')); throw new Error('Your session expired. Please sign in again.'); }
    throw new ApiError(response.status, await response.text() || 'Request failed');
  }
  return response.blob();
}
const demoSong: Song = { id:'demo-midnight', title:'Get Lucky (feat. Pharrell Williams and Nile Rodgers)', artist:'Daft Punk', tonality:'Am', capo:0, votes:0, sections:[
  { name:'Intro', lines:[{type:'chords',chords:[{chord:'Am7',position:0},{chord:'F',position:7},{chord:'C',position:13},{chord:'G',position:20}]},{type:'empty'}]},
  { name:'Verse', lines:[{type:'chords',chords:[{chord:'Am7',position:0},{chord:'F',position:12}]},{type:'lyrics',text:'Paper moons above the street'},{type:'empty'},{type:'chords',chords:[{chord:'C',position:0},{chord:'G',position:15}]},{type:'lyrics',text:'A quiet rhythm finds its feet'}]},
  { name:'Chorus', lines:[{type:'chords',chords:[{chord:'F',position:0},{chord:'C',position:9},{chord:'G',position:16},{chord:'Am7',position:24}]},{type:'lyrics',text:'We turn the room into a song'}]}
] };
// Fictional songs provide varied metadata for trying list controls without a backend.
const demoSongs: Song[] = [demoSong, ...[
  { id: 'demo-lanterns', title: 'Lanterns at Dawn', artist: 'The Paper Moons', tonality: 'C', tuning: 'Standard', bpm: 92, type: 'Chords' },
  { id: 'demo-tide', title: 'Turning Tide', artist: 'The Paper Moons', tonality: 'G', tuning: 'Drop D', bpm: 118, type: 'Tab', sections: [
    { name: 'Intro', lines: [
      { type: 'tab', lines: [
        'D|---------------0----2------|-----------------0----2-----|',
        'A|-----0---------------------|-----0-----------------------|',
        'G|---------2-0-----2----2----|---------2-0-----2----2-----|',
        'D|---0-----------------------|---0-------------------------|',
        'A|---------------------------|-----------------------------|',
        'D|---------------------------|-----------------------------|',
      ] },
      { type: 'empty' },
      { type: 'chords', chords: [{ chord: 'G', position: 3 }, { chord: 'D', position: 16 }] },
      { type: 'lyrics', text: 'e|---3-------2-------|' },
      { type: 'lyrics', text: 'B|---0-------3-------|' },
      { type: 'lyrics', text: 'G|---0-------2-------|' },
      { type: 'lyrics', text: 'D|---0-------0-------|' },
      { type: 'lyrics', text: 'A|---2-------x-------|' },
      { type: 'lyrics', text: 'E|---3---------------|' },
      { type: 'lyrics', text: 'Turn     back' },
      { type: 'lyrics', text: '(x2)' },
    ] },
    { name: 'Verse', lines: [{ type: 'chords', chords: [{ chord: 'G', position: 0 }, { chord: 'D', position: 8 }] }, { type: 'lyrics', text: 'A little light along the way' }] },
  ] } as Song,
  { id: 'demo-orbit', title: 'Little Orbit', artist: 'Northbound Lights', tonality: 'Am', tuning: 'Standard', bpm: 104, type: 'Chords' },
  { id: 'demo-maps', title: 'Maps of Home', artist: 'Northbound Lights', tonality: 'D', tuning: 'Drop D', bpm: 76, type: 'Chords' },
  { id: 'demo-garden', title: 'After the Rain', artist: 'The Paper Moons', tonality: 'Em', tuning: 'Standard', bpm: 132, type: 'Tab' },
].map(song => song.sections ? song : { ...song, raw_content: '[Verse]\nC       G\nA little light along the way\nAm      F\nA melody for another day' })];
const readDemoStorage = (storageKey: string) => typeof localStorage === 'undefined' ? null : localStorage.getItem(storageKey);
const getDemoLibrary = () => JSON.parse(readDemoStorage('chords.demo.library') || '{"playlists":[{"id":"liked","name":"Liked Songs","description":"","kind":"liked"}],"items":[],"songs":[],"artists":[]}');
const ownerQuery = (ownerId?: string, shareId?: string) => { const query = new URLSearchParams(); if (ownerId) query.set('owner_id', ownerId); if (shareId) query.set('share_id', shareId); const value = query.toString(); return value ? `?${value}` : ''; };
const saveDemoLibrary = (value: unknown) => { if (typeof localStorage !== 'undefined') localStorage.setItem('chords.demo.library', JSON.stringify(value)); };
const getDemoPersonalSongs = (): Record<string, Song> => JSON.parse(readDemoStorage('chords.demo.personalSongs') || '{}');
const searchResult = (song: Song, source: Song['search_source']): Song => ({ ...song, id: String(song.id), search_source: source });
export const api = {
  async preferences() { return request<{ preferences: AccountPreferences | null }>('/preferences'); },
  async savePreferences(preferences: AccountPreferences) { return request<{ preferences: typeof preferences }>('/preferences', { method: 'PUT', body: JSON.stringify(preferences) }); },
  async search(query: string, page=1, next_token?: string, signal?: AbortSignal) {
    if (isDemo) return { results: (query.trim() ? demoSongs.filter(x => `${x.title} ${x.artist}`.toLowerCase().includes(query.trim().toLowerCase())) : demoSongs).map(song => searchResult(song, 'catalog')), next_token: undefined };
    const response = await request<{results: Song[]; next_token?:string}>('/songs/search',{method:'POST',body:JSON.stringify({query,page,next_token,limit:20}), signal});
    return { ...response, results: response.results.map(song => searchResult(song, 'catalog')) };
  },
  async artistSongs(artist: string, next_token?: string, signal?: AbortSignal): Promise<ArtistSongsResponse> {
    if (isDemo) {
      const result = await this.search(artist, 1, undefined, signal);
      return { artist: { name: artist }, results: result.results, partial: false };
    }
    const query = new URLSearchParams({ artist_name: artist, limit: '20' });
    if (next_token) query.set('next_token', next_token);
    const response = await request<ArtistSongsResponse>(`/artists/${encodeURIComponent(artist)}/songs?${query}`, { signal });
    return { ...response, results: (response.results ?? []).map(song => {
      const normalizeSource = (source?: string) => source === 'ug' ? 'ultimate-guitar' : source;
      const source = normalizeSource(song.search_source ?? (song as Song & { source?: string }).source);
      const searchSource = source === 'catalog' || source === 'ultimate-guitar' || source === 'tab4u' ? source : 'catalog';
      const attributions = song.source_attributions?.map(item => normalizeSource(item)).filter((item): item is NonNullable<Song['search_source']> => item === 'catalog' || item === 'ultimate-guitar' || item === 'tab4u');
      return { ...song, id: String(song.id), search_source: searchSource, ...(attributions ? { source_attributions: [...new Set(attributions)] } : {}) };
    }) };
  },
  async searchUg(query: string, page = 1, signal?: AbortSignal) {
    if (isDemo) return { results: [] as Song[], hasMore: false };
    const response = await request<{results: Song[]; hasMore?: boolean; source?: string}>('/songs/search', { method:'POST', body:JSON.stringify({query, page, ug_only:true}), signal });
    if (response.source !== 'ug') throw new Error('Ultimate Guitar results are temporarily unavailable.');
    return { results: response.results.map(song => searchResult(song, 'ultimate-guitar')), hasMore: Boolean(response.hasMore) };
  },
  async searchTab4u(query: string, signal?: AbortSignal) {
    if (isDemo) return { results: [] as Song[] };
    const response = await request<{results: Tab4uResult[]; source?: string}>('/songs/search', { method:'POST', body:JSON.stringify({query, tab4u_only:true}), signal });
    if (response.source !== 'tab4u') throw new Error('Tab4U search is temporarily unavailable.');
    return { results: response.results.map(song => searchResult(song, 'tab4u')) };
  },
  async songFromTab4u(songUrl: string, signal?: AbortSignal) {
    if (isDemo) return demoSong;
    const response = await request<{song: Song; source?: string}>('/songs/ingest', { method:'POST', body:JSON.stringify({song_url:songUrl,tab4u_collect:true}), signal });
    if (response.source !== 'tab4u') throw new Error('Tab4U song parsing is temporarily unavailable.');
    return searchResult(response.song, 'tab4u');
  },
  async song(id: string) { if (isDemo) { const localSongs: Song[] = getDemoLibrary().songs ?? []; return localSongs.find(song => song.id === id) ?? demoSongs.find(song => song.id === id) ?? demoSong; } return (await request<{song:Song}>(`/songs/${encodeURIComponent(id)}`)).song; },
  async createSong(input: CreateSongInput): Promise<Song> {
    if (isDemo) {
      const data = getDemoLibrary();
      const now = new Date().toISOString();
      const status = input.status ?? 'published';
      const song: Song = {
        ...input,
        id: `user-${crypto.randomUUID()}`,
        title: input.title.trim(),
        artist: status === 'draft' ? input.artist.trim() : (input.artist.trim() || 'Original'),
        user_owned: true,
        status,
        created_at: now,
        updated_at: now,
      };
      data.songs = [song, ...(data.songs ?? [])];
      saveDemoLibrary(data);
      return song;
    }
    return (await request<{ song: Song }>('/songs', { method: 'POST', body: JSON.stringify({ song: input }) })).song;
  },
  async updateSong(id: string, input: CreateSongInput): Promise<Song> {
    if (isDemo) {
      const data = getDemoLibrary();
      const existing: Song | undefined = (data.songs ?? []).find((item: Song) => item.id === id && item.user_owned);
      if (!existing) throw new Error('Song draft not found.');
      const now = new Date().toISOString();
      const status = input.status ?? existing.status ?? 'published';
      const updated: Song = {
        ...input,
        id: existing.id,
        title: input.title.trim(),
        artist: status === 'draft' ? input.artist.trim() : (input.artist.trim() || 'Original'),
        user_owned: true,
        status,
        created_at: existing.created_at ?? now,
        updated_at: now,
      };
      data.songs = [updated, ...(data.songs ?? []).filter((item: Song) => item.id !== id)];
      saveDemoLibrary(data);
      return updated;
    }
    return (await request<{ song: Song }>(`/songs/${encodeURIComponent(id)}`, { method: 'PUT', body: JSON.stringify({ song: input }) })).song;
  },
  async deleteSong(id: string): Promise<void> {
    if (isDemo) {
      const data = getDemoLibrary();
      const exists = (data.songs ?? []).some((item: Song) => item.id === id && item.user_owned);
      if (!exists) throw new Error('Song not found.');
      data.songs = (data.songs ?? []).filter((item: Song) => item.id !== id);
      data.items = (data.items ?? []).filter((item: PlaylistItem) => item.song_id !== id);
      saveDemoLibrary(data);
      const personal = getDemoPersonalSongs();
      if (Object.prototype.hasOwnProperty.call(personal, id)) {
        delete personal[id];
        if (typeof localStorage !== 'undefined') localStorage.setItem('chords.demo.personalSongs', JSON.stringify(personal));
      }
      return;
    }
    await request<void>(`/songs/${encodeURIComponent(id)}`, { method: 'DELETE' });
  },
  async personalSong(id: string): Promise<Song | undefined> { if (isDemo) return getDemoPersonalSongs()[id]; return (await request<{song:Song | null}>(`/songs/${encodeURIComponent(id)}/personal`)).song ?? undefined; },
  async savePersonalSong(id: string, song: Song): Promise<Song> { if (isDemo) { const songs = getDemoPersonalSongs(); songs[id] = song; localStorage.setItem('chords.demo.personalSongs', JSON.stringify(songs)); return song; } return (await request<{song:Song}>(`/songs/${encodeURIComponent(id)}/personal`, { method:'PUT', body:JSON.stringify({song}) })).song; },
  async restoreOriginalSong(id: string): Promise<void> { if (isDemo) { const songs = getDemoPersonalSongs(); delete songs[id]; localStorage.setItem('chords.demo.personalSongs', JSON.stringify(songs)); return; } await request<void>(`/songs/${encodeURIComponent(id)}/personal`, { method:'DELETE' }); },
  async submitSongCorrection(id: string, song: Song): Promise<{correction_id:string;status:string}> { if (isDemo) throw new Error('Correction submissions are available in the connected app.'); return request<{correction_id:string;status:string}>(`/songs/${encodeURIComponent(id)}/corrections`, { method:'POST', body:JSON.stringify({song}) }); },
  async songFromSource(sourceUrl: string, votes = 0) {
    if (isDemo) return demoSong;
    if (new URL(sourceUrl).hostname === 'www.tab4u.com') return this.songFromTab4u(sourceUrl);
    return (await request<{song:Song}>('/songs/ingest', { method:'POST', body:JSON.stringify({tab_url:sourceUrl,votes,collect:true}) })).song;
  },
  async catalogPlaylists(signal?: AbortSignal) { if (isDemo) return { playlists: [] as CatalogPlaylist[] }; return request<{playlists:CatalogPlaylist[]}>('/catalog/playlists', { signal }); },
  async catalogPlaylist(id:string, nextToken?:string, signal?:AbortSignal) { if (isDemo) throw new Error('Curated playlists are available in the connected app.'); const query = new URLSearchParams({ playlist_id: id }); if (nextToken) query.set('next_token', nextToken); return request<{playlist:CatalogPlaylist;songs:Song[];next_token?:string}>(`/catalog/playlist?${query}`, { signal }); },
  async library() { if(isDemo) return { artists: [], ...getDemoLibrary() }; return request<{playlists:Playlist[];items:PlaylistItem[];songs:Song[];artists:SavedArtist[]}>('/library'); },
  async saveArtist(key:string, name:string) { if (isDemo) { const data = getDemoLibrary(); data.artists ??= []; if (!data.artists.some((artist:SavedArtist) => artist.key === key)) data.artists.push({ key, name }); saveDemoLibrary(data); return { key, name }; } return request<SavedArtist>(`/artists/${encodeURIComponent(key)}/saved`, { method:'PUT', body:JSON.stringify({ name }) }); },
  async removeSavedArtist(key:string) { if (isDemo) { const data = getDemoLibrary(); data.artists = (data.artists ?? []).filter((artist:SavedArtist) => artist.key !== key); saveDemoLibrary(data); return; } return request<void>(`/artists/${encodeURIComponent(key)}/saved`, { method:'DELETE' }); },
  async sharedPlaylist(shareId:string, signal?:AbortSignal) { if (isDemo) throw new Error('Shared playlists are available in the connected app.'); return request<{playlist:Playlist;items:PlaylistItem[];songs:Song[]}>(`/shared-playlists/${encodeURIComponent(shareId)}`, { signal }); },
  async saveSharedPlaylist(shareId:string) { if (isDemo) throw new Error('Shared playlists are available in the connected app.'); return request<{saved:boolean}>('/library/saved-playlists', { method:'POST', body:JSON.stringify({share_id:shareId}) }); },
  async removeSavedPlaylist(shareId:string) { if (isDemo) throw new Error('Shared playlists are available in the connected app.'); return request<void>(`/library/saved-playlists/${encodeURIComponent(shareId)}`, { method:'DELETE' }); },
  async updatePlaylistSharing(id:string, settings:Pick<Playlist,'visibility'|'edit_permission'> & {editor_ids?:string[]}) { if (isDemo) throw new Error('Sharing is available in the connected app.'); return request<Playlist>(`/playlists/${encodeURIComponent(id)}/sharing`, { method:'PUT', body:JSON.stringify(settings) }); },
  async createPlaylist(name:string, kind:'user'|'liked'='user', description='') { if(isDemo){const d=getDemoLibrary();const p={id:kind==='liked'?'liked':crypto.randomUUID(),name,description,kind};if(!d.playlists.some((x:Playlist)=>x.id===p.id))d.playlists.push(p);saveDemoLibrary(d);return p;} return request<Playlist>('/playlists',{method:'POST',body:JSON.stringify({id:kind==='liked'?'liked':undefined,name,description,kind})}); },
  async updatePlaylist(id:string, changes:Partial<Pick<Playlist, 'name' | 'description'>>, ownerId?:string, shareId?:string) { if(isDemo){const d=getDemoLibrary();const p=d.playlists.find((x:Playlist)=>x.id===id);Object.assign(p,changes);saveDemoLibrary(d);return p;} return request<Playlist>(`/playlists/${encodeURIComponent(id)}${ownerQuery(ownerId,shareId)}`,{method:'PATCH',body:JSON.stringify(changes)}); },
  async playlistCover(id:string, revision:string, ownerId?:string, shareId?:string) { const cacheKey = `${ownerId ?? ''}:${shareId ?? ''}:${id}:${revision}`; if(isDemo){const p=getDemoLibrary().playlists.find((x:Playlist & { cover_data?: string })=>x.id===id); if (!p?.cover_data || !p.cover_content_type) throw new Error('playlist cover not found'); const binary = atob(p.cover_data); return new Blob([Uint8Array.from(binary, byte => byte.charCodeAt(0))], { type: p.cover_content_type }); } const cached = coverRequests.get(cacheKey); if (cached) return cached; const request = requestCover(`/playlists/${encodeURIComponent(id)}/cover${ownerQuery(ownerId,shareId)}`); coverRequests.set(cacheKey, request); if (coverRequests.size > 8) coverRequests.delete(coverRequests.keys().next().value!); request.catch(() => coverRequests.delete(cacheKey)); return request; },
  async uploadPlaylistCover(id:string, contentType:string, data:string, ownerId?:string, shareId?:string) { if(isDemo){const d=getDemoLibrary();const p=d.playlists.find((x:Playlist & { cover_data?: string })=>x.id===id);if(!p)throw new Error('playlist not found');Object.assign(p,{cover_content_type:contentType,cover_revision:crypto.randomUUID(),cover_data:data});saveDemoLibrary(d);return p as Playlist;} return request<Playlist>(`/playlists/${encodeURIComponent(id)}/cover${ownerQuery(ownerId,shareId)}`,{method:'PUT',body:JSON.stringify({content_type:contentType,data})}); },
  async removePlaylistCover(id:string, ownerId?:string, shareId?:string) { if(isDemo){const d=getDemoLibrary();const p=d.playlists.find((x:Playlist & { cover_data?: string })=>x.id===id);if(p){delete p.cover_data;delete p.cover_content_type;delete p.cover_revision;saveDemoLibrary(d);}return;} return request<void>(`/playlists/${encodeURIComponent(id)}/cover${ownerQuery(ownerId,shareId)}`,{method:'DELETE'}); },
  async renamePlaylist(id:string,name:string) { return this.updatePlaylist(id, { name }); },
  async deletePlaylist(id:string, ownerId?:string) { if(isDemo){const d=getDemoLibrary();d.playlists=d.playlists.filter((x:Playlist)=>x.id!==id);d.items=d.items.filter((x:{playlist_id:string})=>x.playlist_id!==id);saveDemoLibrary(d);return;} return request<void>(`/playlists/${encodeURIComponent(id)}${ownerQuery(ownerId)}`,{method:'DELETE'}); },
  async addSong(playlistId:string,songId:string,song?:Song, ownerId?:string, shareId?:string) { if(isDemo){const d=getDemoLibrary();if(!d.items.some((x:{playlist_id:string;song_id:string})=>x.playlist_id===playlistId&&x.song_id===songId)){d.items.push({playlist_id:playlistId,song_id:songId});if(!d.songs.some((x:Song)=>x.id===songId))d.songs.push(song ?? demoSongs.find(item => item.id === songId) ?? demoSong);saveDemoLibrary(d);}return;} const external = song?.search_source === 'tab4u' || song?.search_source === 'ultimate-guitar'; return request(`/playlists/${encodeURIComponent(playlistId)}/songs/${encodeURIComponent(songId)}${ownerQuery(ownerId,shareId)}`,{method:'PUT',body:external && song ? JSON.stringify({song:{title:song.title,artist:song.artist,source_url:song.source_url,search_source:song.search_source}}) : undefined}); },
  async removeSong(playlistId:string,songId:string, ownerId?:string, shareId?:string) { if(isDemo){const d=getDemoLibrary();d.items=d.items.filter((x:{playlist_id:string;song_id:string})=>x.playlist_id!==playlistId||x.song_id!==songId);saveDemoLibrary(d);return;} return request(`/playlists/${encodeURIComponent(playlistId)}/songs/${encodeURIComponent(songId)}${ownerQuery(ownerId,shareId)}`,{method:'DELETE'}); },
  async reorderPlaylist(playlistId:string, songIds:string[], revision?:number, ownerId?:string, shareId?:string) { if (isDemo) { const d = getDemoLibrary(); d.items = d.items.map((item: PlaylistItem) => item.playlist_id === playlistId ? { ...item, order: songIds.indexOf(item.song_id) } : item); const playlist = d.playlists.find((item: Playlist) => item.id === playlistId); if (playlist) playlist.revision = (playlist.revision ?? 0) + 1; saveDemoLibrary(d); return playlist; } return request<Playlist>(`/playlists/${encodeURIComponent(playlistId)}/order${ownerQuery(ownerId,shareId)}`, { method: 'PUT', body: JSON.stringify({ song_ids: songIds, ...(revision == null ? {} : { revision }) }) }); },
  async shapes(chord:string, tuning?: string, sourceUrl?: string, instrument?: Instrument) { if(isDemo) return []; const query = new URLSearchParams({ chord_name: canonicalChordShapeName(chord) }); if (tuning) query.set('tuning', tuning); if (sourceUrl) query.set('source_url', sourceUrl); if (instrument) query.set('instrument', instrument); return (await request<{shapes:unknown[]}>(`/chord-shapes?${query}`)).shapes; }
};
