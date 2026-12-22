import { SongCover } from './SongCover';
import type { Song } from './types';
import './song-card.css';

/** Renders a song target while keeping the artist name as an independent navigation action. */
export function SongCard({
  song,
  openSong,
  openArtist,
}: {
  song: Song;
  openSong: () => void;
  openArtist: (artist: string) => void;
}) {
  return (
    <div className="song-card interactive-song-card">
      <button type="button" className="song-card-open" onClick={openSong} tabIndex={-1} aria-hidden="true" />
      <SongCover id={song.id} title={song.title} artist={song.artist} album={song.album} url={song.album_cover_url} />
      <div className="song-card-info">
        <div className="song-card-title-wrap"><button type="button" className="song-card-title" onClick={openSong} aria-label={`Open ${song.title}`}>{song.title}</button></div>
        <div className="song-card-meta">
          <button type="button" className="song-card-artist" onClick={() => openArtist(song.artist)}>
            {song.artist}
          </button>
        </div>
      </div>
      {(song.status === 'draft' || song.tonality || song.capo != null) && <div className="song-card-badges">
        {song.status === 'draft' && <span className="meta-badge is-draft">Draft</span>}
        {song.tonality && <span className="meta-badge">{song.tonality}</span>}
        {song.capo != null && <span className="meta-badge">Capo {song.capo}</span>}
      </div>}
    </div>
  );
}
