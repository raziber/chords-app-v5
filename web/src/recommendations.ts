import { likedSongIds } from './likedSongs';
import { normalizedRecommendationArtist } from './recommendationPool';
import { mergeUniqueSongs, songIdentity } from './songIdentity';
import type { Playlist, PlaylistItem, Song } from './types';

export type RecommendationContext = {
  history: Song[];
  playlistItems: PlaylistItem[];
  discovery: number;
  discoverySongIds?: string[];
};

export type HomeSuggestionInput = {
  history: Song[];
  librarySongs: Song[];
  playlists: Playlist[];
  libraryItems: PlaylistItem[];
  discovery?: number;
  pool?: { songs: Song[]; items: PlaylistItem[] };
  limit?: number;
};

const normalized = (value?: string) => value?.trim().replace(/\s+/g, ' ').toLocaleLowerCase() ?? '';
const language = (song: Song) => /[\u0590-\u05ff]/.test(`${song.title} ${song.artist}`) ? 'hebrew' : 'other';

function homeSuggestionKeys(song: Song): string[] {
  const keys = [songIdentity(song)];
  const title = normalized(song.title);
  const artist = normalized(song.artist);
  if (title && artist) keys.push(`song:${artist}|${title}`);
  return keys;
}

function dedupeSuggestions(songs: Song[], seen = new Set<string>()): Song[] {
  const unique: Song[] = [];
  for (const song of songs) {
    if (song.status === 'draft') continue;
    const keys = homeSuggestionKeys(song);
    if (keys.some(key => seen.has(key))) continue;
    keys.forEach(key => seen.add(key));
    unique.push(song);
  }
  return unique;
}

/**
 * Builds a single deduplicated Home Suggested list from recent plays, saved/library songs,
 * and recommendation-pool matches, balanced by the user's discovery preference.
 */
export function buildHomeSuggestions({
  history,
  librarySongs,
  playlists,
  libraryItems,
  discovery = 50,
  pool,
  limit = 8,
}: HomeSuggestionInput): Song[] {
  if (limit <= 0) return [];

  const nonDraftLibrary = librarySongs.filter(song => song.status !== 'draft');
  const likedIds = likedSongIds(playlists, libraryItems);
  const recent = dedupeSuggestions(history);
  const saved = dedupeSuggestions(nonDraftLibrary.filter(song => likedIds.has(song.id)));
  const otherLibrary = dedupeSuggestions(nonDraftLibrary.filter(song => !likedIds.has(song.id)));
  const familiar = dedupeSuggestions([...recent, ...saved, ...otherLibrary]);

  const poolSongs = (pool?.songs ?? []).filter(song => song.status !== 'draft');
  const allCandidates = mergeUniqueSongs(nonDraftLibrary, poolSongs);
  const allItems = [...libraryItems, ...(pool?.items ?? [])];
  const discoverySongIds = poolSongs.map(song => song.id);
  const seeds = familiar.slice(0, 3);

  const recommendedRaw: Song[] = [];
  if (seeds.length > 0 && allCandidates.length > 0) {
    const perSeed = seeds.map(seed =>
      recommendSimilarSongs(seed, allCandidates, {
        history,
        playlistItems: allItems,
        discovery,
        discoverySongIds,
      }),
    );
    const maxLen = Math.max(0, ...perSeed.map(list => list.length));
    for (let index = 0; index < maxLen; index += 1) {
      for (const list of perSeed) {
        if (list[index]) recommendedRaw.push(list[index]);
      }
    }
  }
  if (poolSongs.length > 0 && recommendedRaw.length < limit) {
    const popularPool = [...poolSongs].sort(
      (left, right) => (right.votes ?? 0) - (left.votes ?? 0) || left.title.localeCompare(right.title),
    );
    recommendedRaw.push(...popularPool);
  }
  const recommended = dedupeSuggestions(recommendedRaw);

  if (recommended.length === 0) return familiar.slice(0, limit);
  if (familiar.length === 0) return recommended.slice(0, limit);

  const discoveryRatio = Math.max(0, Math.min(100, discovery)) / 100;
  const recTarget = Math.min(recommended.length, Math.round(limit * (0.25 + discoveryRatio * 0.5)));
  const familiarTarget = Math.min(familiar.length, limit - recTarget);

  const familiarPicks = familiar.slice(0, familiarTarget);
  const chosenSeen = new Set<string>();
  familiarPicks.forEach(song => homeSuggestionKeys(song).forEach(key => chosenSeen.add(key)));
  const recPicks = dedupeSuggestions(recommended, chosenSeen).slice(0, recTarget);

  const blended: Song[] = [];
  const preferDiscoveryFirst = discoveryRatio >= 0.7;
  const first = preferDiscoveryFirst ? recPicks : familiarPicks;
  const second = preferDiscoveryFirst ? familiarPicks : recPicks;
  const pairs = Math.max(first.length, second.length);
  for (let index = 0; index < pairs; index += 1) {
    if (first[index]) blended.push(first[index]);
    if (second[index]) blended.push(second[index]);
  }

  if (blended.length < limit) {
    const finalSeen = new Set<string>();
    blended.forEach(song => homeSuggestionKeys(song).forEach(key => finalSeen.add(key)));
    const remaining = dedupeSuggestions([...familiar, ...recommended], finalSeen);
    blended.push(...remaining.slice(0, limit - blended.length));
  }

  return blended.slice(0, limit);
}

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
