import type { Song } from '../../lib/types';
import './song-opening.css';

/** Shows the current song request without blocking navigation or other controls. */
export function SongOpening({ song }: { song: Song }) {
  return <div className="song-opening" role="status" aria-live="polite">
    <div className="song-opening-content">
      <span className="song-opening-spinner" aria-hidden="true" />
      <div className="song-opening-text">
        <strong>Opening song…</strong>
        <span dir="auto">{song.title}</span>
      </div>
    </div>
  </div>;
}
