import { useEffect, useState } from 'react';
import { loadRecommendationPool, type RecommendationPool } from './recommendationPool';
import { recommendSimilarSongs } from './recommendations';
import { mergeUniqueSongs, songIdentity } from './songIdentity';
import { groupSongResults } from './SearchScreen';
import { SongCard } from './SongCard';
import { SongActionsMenu } from './SongActionsMenu';
import { useSongListView } from './songListView';
import type { Playlist, PlaylistItem, Song } from './types';

type Props = { song: Song; librarySongs: Song[]; libraryItems: PlaylistItem[]; history: Song[]; discovery: number; playlists: Playlist[]; openSong: (song: Song, fallback?: Song[], source?: string) => void; openArtist: (artist: string) => void; addToQueue: (song: Song) => void; refreshLibrary: () => void | Promise<void>; onError: (message: string) => void };

/** Keeps discovery from other artists independent of the complete same-artist list. */
export function SongRecommendations({ song, librarySongs, libraryItems, history, discovery, playlists, openSong, openArtist, addToQueue, refreshLibrary, onError }: Props) {
  const [pool, setPool] = useState<RecommendationPool>({ songs: [], items: [], partial: false });
  const [loading, setLoading] = useState(true), [error, setError] = useState<string>();
  const [retry, setRetry] = useState(0);
  const identity = songIdentity(song);
  useEffect(() => {
    const controller = new AbortController();
    setPool({ songs: [], items: [], partial: false }); setLoading(true); setError(undefined);
    loadRecommendationPool([song], controller.signal).then(result => {
      if (!controller.signal.aborted) setPool(result);
    }).catch(cause => {
      if (!controller.signal.aborted) setError(cause instanceof Error ? cause.message : 'Could not load similar songs.');
    }).finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [identity, song.artist, retry]);
  const candidates = mergeUniqueSongs(librarySongs, pool.songs);
  const ranked = recommendSimilarSongs(song, candidates, { history, playlistItems: [...libraryItems, ...pool.items], discovery, discoverySongIds: pool.songs.map(item => item.id) }).slice(0, 12);
  const groups = groupSongResults(ranked);
  const list = useSongListView(groups.map(group => group.primary), identity, 'Recommended');
  return <section className="artist-more" aria-labelledby="similar-songs-title">
    <div className="section-head"><h2 id="similar-songs-title">Similar songs</h2></div>
    <p>Discover other artists through your playlists, listening history, and curated collections.</p>
    {loading && <p role="status">Loading similar songs…</p>}
    {(error || pool.partial) && <div className="screen-error" role="alert"><span>{error ?? 'Some suggestions could not be loaded.'}</span><button type="button" onClick={() => setRetry(value => value + 1)}>Retry</button></div>}
    {list.controls}
    {!loading && !error && !ranked.length && <p>No related songs from other artists found yet.</p>}
    {!loading && ranked.length > 0 && !list.songs.length && <p>No songs match the current filters.</p>}
    <div className="song-list">{list.songs.map(item => <div className="song-result" key={songIdentity(item)}>
      <SongCard song={item} openSong={() => openSong(item, list.songs, 'Similar songs')} openArtist={openArtist} details={[item.tonality, item.type].filter(Boolean).join(' · ')}/>
      <SongActionsMenu song={item} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue}/>
    </div>)}</div>
  </section>;
}
