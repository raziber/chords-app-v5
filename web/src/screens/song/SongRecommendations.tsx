import { ErrorMessage, SectionHead } from '../../components/SharedUI';
import { SongResult } from '../../components/SongResult';
import { useEffect, useState } from 'react';
import { loadRecommendationPool, type RecommendationPool } from '../../lib/recommendations/recommendationPool';
import { recommendSimilarSongs } from '../../lib/recommendations/recommendations';
import { mergeUniqueSongs, songIdentity } from '../../lib/songs/songIdentity';
import { groupSongResults } from '../../lib/songs/songGroups';
import { SongActionsMenu } from '../../components/SongActionsMenu';
import { useSongListView } from '../../components/song-list/songListView';
import type { Playlist, PlaylistItem, Song } from '../../lib/types';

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
    <SectionHead id="similar-songs-title" title="More like this" />
    {loading && <p role="status">Loading similar songs…</p>}
    {(error || pool.partial) && <ErrorMessage message={error ?? 'Some suggestions could not be loaded.'} onRetry={() => setRetry(value => value + 1)} />}
    {list.controls}
    {!loading && !error && !ranked.length && <p>No related songs from other artists found yet.</p>}
    {!loading && ranked.length > 0 && !list.songs.length && <p>No songs match the current filters.</p>}
    <div className="song-list">{list.songs.map(item => <SongResult key={songIdentity(item)} song={item} openSong={() => openSong(item, list.songs, 'More like this')} openArtist={openArtist} menu={<SongActionsMenu song={item} playlists={playlists} refreshLibrary={refreshLibrary} onError={onError} addToQueue={addToQueue}/>} />)}</div>
  </section>;
}
