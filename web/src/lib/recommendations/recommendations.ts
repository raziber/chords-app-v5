import { normalizedRecommendationArtist } from './recommendationPool';
import { songIdentity } from '../songs/songIdentity';
import type { PlaylistItem, Song } from '../types';

export type RecommendationContext = {
  history: Song[];
  playlistItems: PlaylistItem[];
  discovery: number;
  discoverySongIds?: string[];
};
const normalized = (value?: string) => value?.trim().replace(/\s+/g, ' ').toLocaleLowerCase() ?? '';
const language = (song: Song) => /[\u0590-\u05ff]/.test(`${song.title} ${song.artist}`) ? 'hebrew' : 'other';

/** Ranks other artists using curated connections and personal familiarity; technical similarity has little weight. */
export function recommendSimilarSongs(current: Song, candidates: Song[], context: RecommendationContext): Song[] {
  const currentIdentity = songIdentity(current);
  const currentArtist = normalizedRecommendationArtist(current.artist);
  const anchorIds = new Set([current.id, ...candidates.filter(song => normalizedRecommendationArtist(song.artist) === currentArtist).map(song => song.id)]);
  const relatedPlaylists = new Set(context.playlistItems.filter(item => anchorIds.has(item.song_id)).map(item => item.playlist_id));
  const relatedSongs = new Set(context.playlistItems.filter(item => relatedPlaylists.has(item.playlist_id)).map(item => item.song_id));
  const savedSongs = new Set(context.playlistItems.filter(item => !item.playlist_id.startsWith('catalog:')).map(item => item.song_id));
  const discoverySongs = new Set(context.discoverySongIds);
  const recentPlays = new Map<string, number>(), artistPlays = new Map<string, number>();
  context.history.forEach(song => {
    const identity = songIdentity(song), artist = normalizedRecommendationArtist(song.artist);
    recentPlays.set(identity, (recentPlays.get(identity) ?? 0) + 1);
    artistPlays.set(artist, (artistPlays.get(artist) ?? 0) + 1);
  });
  const discovery = Math.max(0, Math.min(100, context.discovery)) / 100;
  const unique = new Map<string, Song>();
  candidates.forEach(song => {
    const identity = songIdentity(song), artist = normalizedRecommendationArtist(song.artist);
    if (identity !== currentIdentity && artist !== currentArtist && (relatedSongs.has(song.id) || discoverySongs.has(song.id) && language(song) === language(current)) && !unique.has(identity)) unique.set(identity, song);
  });
  return [...unique.values()].map(song => {
    const played = recentPlays.get(songIdentity(song)) ?? 0;
    const saved = savedSongs.has(song.id);
    const artistFamiliarity = Math.min(1, (artistPlays.get(normalizedRecommendationArtist(song.artist)) ?? 0) * 0.2);
    const popularity = Math.min(1, Math.log1p(Math.max(0, song.votes ?? 0)) / 10);
    const musicalAffinity = Number(Boolean(current.type && song.type && normalized(current.type) === normalized(song.type))) * 0.25
      + Number(Boolean(current.tuning && song.tuning && normalized(current.tuning) === normalized(song.tuning))) * 0.2
      + Number(Boolean(current.tonality && song.tonality && normalized(current.tonality) === normalized(song.tonality))) * 0.2;
    const relevance = Number(relatedSongs.has(song.id)) * 3 + musicalAffinity + popularity;
    const familiarity = Math.min(2, played * 0.8 + Number(saved) * 0.8 + artistFamiliarity);
    const novelty = Number(!played && !saved) * 1.5 + Number(!artistFamiliarity) * 0.5;
    return { song, score: relevance + (1 - discovery) * familiarity + discovery * novelty };
  }).sort((left, right) => right.score - left.score || left.song.title.localeCompare(right.song.title)).map(item => item.song);
}
