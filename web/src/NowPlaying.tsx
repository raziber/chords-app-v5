/** Compact return-to-song bar shown outside the reader once a song has been opened this session. */
import type { Song } from './types';

/**
 * Renders the last opened song as a single tap target. It carries no playback state: audio
 * helpers stop when the reader closes, so the bar only offers a way back.
 */
export function NowPlaying({ song, onOpen }: { song: Song; onOpen: () => void }) {
  const title = song.title || 'Untitled';
  return <button type="button" className="now-playing" aria-label={`Return to ${title}`} onClick={onOpen}>
    <span className="now-playing-glyph" aria-hidden="true">♫</span>
    <span className="now-playing-text" dir="auto"><strong>{title}</strong>{song.artist && <small>{song.artist}</small>}</span>
  </button>;
}
