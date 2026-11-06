import { SongCover } from './SongCover';
import type { Song } from './types';
import './song-card.css';

/** Renders a song target while keeping the artist name as an independent navigation action. */
export function SongCard({
  song,
  openSong,
  openArtist,
  details,
  source,
}: {
  song: Song;
  openSong: () => void;
  openArtist: (artist: string) => void;
  details?: string;
  source?: string;
}) {
  return (
    <div className="song-card interactive-song-card">
      <button type="button" className="song-card-open" onClick={openSong}>
        <SongCover title={song.title} url={song.album_cover_url} />
        <span>
          <strong>{song.title}</strong>
          <small className="song-card-details">{details}</small>
          {source && <small className="song-source">Source: {source}</small>}
        </span>
      </button>
      <button
        type="button"
        className="song-card-artist"
        onClick={() => openArtist(song.artist)}
      >
        {song.artist}
      </button>
    </div>
  );
}
