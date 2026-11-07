import { SongCover } from './SongCover';
import type { Song } from './types';
import './song-opening.css';

/** Shows the current song request without blocking navigation or other controls. */
export function SongOpening({ song }: { song: Song }) {
  return <div className="song-opening" role="status" aria-live="polite">
    {song.album_cover_url
      ? <SongCover title={song.title} url={song.album_cover_url}/>
      : <span className="song-opening-icon" aria-hidden="true">♫</span>}
    <div className="song-opening-text">
      <strong dir="auto">{song.title}</strong>
      <span>Opening song…</span>
    </div>
    <span className="song-opening-spinner" aria-hidden="true" />
  </div>;
}
