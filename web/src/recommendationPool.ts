import { api } from './api';
import { mergeUniqueSongs } from './songIdentity';
import type { PlaylistItem, Song } from './types';

export type RecommendationPool = { songs: Song[]; items: PlaylistItem[]; partial: boolean };
export const normalizedRecommendationArtist = (artist: string) => artist.normalize('NFKD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

let cachedPool: RecommendationPool | undefined;

/** Last loaded pool, so a remounted Home starts blended instead of swapping songs in. */
export function peekRecommendationPool(): RecommendationPool {
  return cachedPool ?? { songs: [], items: [], partial: false };
}

/** Loads a bounded public catalog sample, prioritizing playlists containing the seed artists. */
export async function loadRecommendationPool(seeds: Song[], signal: AbortSignal): Promise<RecommendationPool> {
  const { playlists } = await api.catalogPlaylists(signal);
  const artists = new Set(seeds.map(song => normalizedRecommendationArtist(song.artist)));
  const ordered = [...playlists].sort((a, b) => Number(b.preview_songs?.some(song => artists.has(normalizedRecommendationArtist(song.artist))) ?? false) - Number(a.preview_songs?.some(song => artists.has(normalizedRecommendationArtist(song.artist))) ?? false));
  const pages = await Promise.allSettled(ordered.slice(0, 3).map(playlist => api.catalogPlaylist(playlist.id, undefined, signal)));
  if (signal.aborted) throw new DOMException('Aborted', 'AbortError');
  let songs: Song[] = [];
  const items: PlaylistItem[] = [];
  playlists.forEach(playlist => {
    songs = mergeUniqueSongs(songs, playlist.preview_songs ?? []);
    (playlist.preview_songs ?? []).forEach(song => items.push({ playlist_id: `catalog:${playlist.id}`, song_id: song.id }));
  });
  pages.forEach((page, index) => {
    if (page.status !== 'fulfilled') return;
    songs = mergeUniqueSongs(songs, page.value.songs);
    page.value.songs.forEach(song => items.push({ playlist_id: `catalog:${ordered[index].id}`, song_id: song.id }));
  });
  cachedPool = { songs, items, partial: pages.some(page => page.status === 'rejected') };
  return cachedPool;
}
