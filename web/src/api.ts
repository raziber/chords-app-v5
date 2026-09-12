import type { Playlist, Song } from './types';
const base = import.meta.env.VITE_AWS_API_BASE_URL?.replace(/\/$/, '');
export const isDemo = !base;
let token = sessionStorage.getItem('chords.id-token') || '';
export function setToken(value: string) { token = value; value ? sessionStorage.setItem('chords.id-token', value) : sessionStorage.removeItem('chords.id-token'); }
async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  if (!base) throw new Error('Demo mode');
  const response = await fetch(`${base}${path}`, { ...init, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}`, ...init.headers } });
  if (!response.ok) throw new Error(response.status === 401 ? 'Your session expired. Please sign in again.' : await response.text() || 'Request failed');
  return response.status === 204 ? undefined as T : response.json();
}
const demoSong: Song = { id:'demo-midnight', title:'Midnight Windows', artist:'The Practice Room', tonality:'Am', capo:0, votes:0, sections:[
  { name:'Intro', lines:[{type:'chords',chords:[{chord:'Am7',position:0},{chord:'F',position:7},{chord:'C',position:13},{chord:'G',position:20}]},{type:'empty'}]},
  { name:'Verse', lines:[{type:'chords',chords:[{chord:'Am7',position:0},{chord:'F',position:12}]},{type:'lyrics',text:'Paper moons above the street'},{type:'empty'},{type:'chords',chords:[{chord:'C',position:0},{chord:'G',position:15}]},{type:'lyrics',text:'A quiet rhythm finds its feet'}]},
  { name:'Chorus', lines:[{type:'chords',chords:[{chord:'F',position:0},{chord:'C',position:9},{chord:'G',position:16},{chord:'Am7',position:24}]},{type:'lyrics',text:'We turn the room into a song'}]}
] };
const getDemoLibrary = () => JSON.parse(localStorage.getItem('chords.demo.library') || '{"playlists":[{"id":"liked","name":"Liked Songs","kind":"liked"}],"items":[],"songs":[]}');
const saveDemoLibrary = (value: unknown) => localStorage.setItem('chords.demo.library', JSON.stringify(value));
export const api = {
  async search(query: string, page=1, next_token?: string) { if (isDemo) return { results: query.trim() ? [demoSong].filter(x => `${x.title} ${x.artist}`.toLowerCase().includes(query.toLowerCase())) : [demoSong], next_token: undefined }; return request<{results: Song[]; next_token?:string}>('/songs/search',{method:'POST',body:JSON.stringify({query,page,next_token,limit:20})}); },
  async song(id: string) { if(isDemo) return demoSong; return (await request<{song:Song}>(`/songs/${encodeURIComponent(id)}`)).song; },
  async library() { if(isDemo) return getDemoLibrary(); return request<{playlists:Playlist[];items:{playlist_id:string;song_id:string}[];songs:Song[]}>('/library'); },
  async createPlaylist(name:string, kind:'user'|'liked'='user') { if(isDemo){const d=getDemoLibrary();const p={id:kind==='liked'?'liked':crypto.randomUUID(),name,kind};if(!d.playlists.some((x:Playlist)=>x.id===p.id))d.playlists.push(p);saveDemoLibrary(d);return p;} return request<Playlist>('/playlists',{method:'POST',body:JSON.stringify({id:kind==='liked'?'liked':undefined,name,kind})}); },
  async renamePlaylist(id:string,name:string) { if(isDemo){const d=getDemoLibrary();const p=d.playlists.find((x:Playlist)=>x.id===id);p.name=name;saveDemoLibrary(d);return p;} return request<Playlist>(`/playlists/${id}`,{method:'PATCH',body:JSON.stringify({name})}); },
  async deletePlaylist(id:string) { if(isDemo){const d=getDemoLibrary();d.playlists=d.playlists.filter((x:Playlist)=>x.id!==id);d.items=d.items.filter((x:{playlist_id:string})=>x.playlist_id!==id);saveDemoLibrary(d);return;} return request<void>(`/playlists/${id}`,{method:'DELETE'}); },
  async addSong(playlistId:string,songId:string) { if(isDemo){const d=getDemoLibrary();if(!d.items.some((x:{playlist_id:string;song_id:string})=>x.playlist_id===playlistId&&x.song_id===songId)){d.items.push({playlist_id:playlistId,song_id:songId});if(!d.songs.some((x:Song)=>x.id===songId))d.songs.push(demoSong);saveDemoLibrary(d);}return;} return request(`/playlists/${playlistId}/songs/${songId}`,{method:'PUT'}); },
  async removeSong(playlistId:string,songId:string) { if(isDemo){const d=getDemoLibrary();d.items=d.items.filter((x:{playlist_id:string;song_id:string})=>x.playlist_id!==playlistId||x.song_id!==songId);saveDemoLibrary(d);return;} return request(`/playlists/${playlistId}/songs/${songId}`,{method:'DELETE'}); },
  async shapes(chord:string) { if(isDemo) return []; return (await request<{shapes:unknown[]}>(`/chord-shapes?chord_name=${encodeURIComponent(chord)}`)).shapes; }
};
