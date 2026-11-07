import { SongCover } from './SongCover';
import type { Song } from './types';
import './song-opening.css';

/** Shows the current song request without blocking navigation or other controls. */
export function SongOpening({ song }: { song: Song }) {
  return <div className="song-opening" role="status" aria-live="polite">
    <SongCover title={song.title} url={song.album_cover_url}/>
    <div className="song-opening-text">
      <span className="song-opening-label">Opening song</span>
      <strong dir="auto">{song.title}</strong>
      <span className="song-opening-artist" dir="auto">{song.artist}</span>
    </div>
    <span className="song-opening-spinner" aria-hidden="true" />
  </div>;
}
