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
      <button type="button" className="song-card-cover" onClick={openSong} aria-label={`Open ${song.title}`}>
        <SongCover title={song.title} url={song.album_cover_url} />
      </button>
      <div className="song-card-info">
        <button type="button" className="song-card-title" onClick={openSong}>
          {song.title}
        </button>
        <button type="button" className="song-card-artist" onClick={() => openArtist(song.artist)}>
          {song.artist}
        </button>
        {details && <small className="song-card-details">{details}</small>}
        {source && <small className="song-source">Source: {source}</small>}
      </div>
    </div>
  );
}
