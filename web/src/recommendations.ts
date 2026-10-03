import { songIdentity } from './songIdentity';
import type { PlaylistItem, Song } from './types';

export type RecommendationContext = {
  history: Song[];
  playlistItems: PlaylistItem[];
  discovery: number;
};

const normalized = (value?: string) => value?.trim().replace(/\s+/g, ' ').toLocaleLowerCase() ?? '';

/** Ranks related songs using artist and playlist context, with a discovery-aware familiarity balance. */
export function recommendSimilarSongs(current: Song, candidates: Song[], context: RecommendationContext): Song[] {
  const currentIdentity = songIdentity(current);
  const currentArtist = normalized(current.artist);
  const playlistsBySong = new Map<string, Set<string>>();
  context.playlistItems.forEach(item => {
    const playlists = playlistsBySong.get(item.song_id) ?? new Set<string>();
    playlists.add(item.playlist_id);
    playlistsBySong.set(item.song_id, playlists);
  });
  const currentPlaylists = playlistsBySong.get(current.id) ?? new Set<string>();
  const recentPlays = new Map<string, number>();
  context.history.forEach(song => recentPlays.set(songIdentity(song), (recentPlays.get(songIdentity(song)) ?? 0) + 1));
  const savedSongs = new Set(context.playlistItems.map(item => item.song_id));
  const discovery = Math.max(0, Math.min(100, context.discovery)) / 100;
  const unique = new Map<string, Song>();
  const sharesPlaylist = (song: Song) => [...(playlistsBySong.get(song.id) ?? [])].some(id => currentPlaylists.has(id));

  candidates.forEach(song => {
    const identity = songIdentity(song);
    const sharedPlaylist = sharesPlaylist(song);
    const sameArtist = normalized(song.artist) === currentArtist;
    if (identity !== currentIdentity && (sameArtist || sharedPlaylist) && !unique.has(identity)) unique.set(identity, song);
  });

  return [...unique.values()]
    .map(song => {
      const identity = songIdentity(song);
      const sameArtist = normalized(song.artist) === currentArtist;
      const sharedPlaylist = sharesPlaylist(song);
      const played = recentPlays.get(identity) ?? 0;
      const saved = savedSongs.has(song.id);
      const popularity = Math.log1p(Math.max(0, song.votes ?? 0)) / 10;
      const musicalAffinity = Number(Boolean(current.type && song.type && normalized(current.type) === normalized(song.type))) * 0.25
        + Number(Boolean(current.tuning && song.tuning && normalized(current.tuning) === normalized(song.tuning))) * 0.2
        + Number(Boolean(current.tonality && song.tonality && normalized(current.tonality) === normalized(song.tonality))) * 0.2;
      const relevance = Number(sameArtist) * 4 + Number(sharedPlaylist) * 3 + musicalAffinity + popularity;
      const familiarity = Math.min(2, played * 0.8 + Number(saved) * 0.8);
      const novelty = Number(!played && !saved) * 1.5 + Number(!sameArtist) * 0.5;
      return { song, score: relevance + (1 - discovery) * familiarity + discovery * novelty };
    })
    .sort((left, right) => right.score - left.score || left.song.title.localeCompare(right.song.title))
    .map(item => item.song);
}
