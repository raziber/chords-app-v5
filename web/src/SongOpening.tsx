import './song-opening.css';

/** Shows the current song request without blocking navigation or other controls. */
export function SongOpening({ title }: { title: string }) {
  return <div className="song-opening" role="status" aria-live="polite">
    <span className="song-opening-spinner" aria-hidden="true" />
    <span className="song-opening-text"><strong>Opening song…</strong><span dir="auto">{title}</span><small>This may take a moment.</small></span>
  </div>;
}
