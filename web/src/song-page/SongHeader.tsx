/** Displays the song identity and interactive metadata. */
import { useEffect, useRef, type Dispatch, type SetStateAction, type ReactNode } from "react";
import { SongCover } from "../SongCover";
import { safeSourceLink } from "./songPageUtils";
import type { Song } from "../types";

type Props = {
  actions: ReactNode;
  activeSong: Song;
  onBack: () => void;
  onArtist: (artist: string) => void;
  displayedKey?: string;
  tuning?: string;
  bpm: number;
  showMetronome: boolean;
  setShowMetronome: Dispatch<SetStateAction<boolean>>;
  showKeyNotes: boolean;
  showTuningNotes: boolean;
  setShowKeyNotes: Dispatch<SetStateAction<boolean>>;
  setShowTuningNotes: Dispatch<SetStateAction<boolean>>;
};
export function SongHeader({
  actions,
  activeSong,
  onBack,
  onArtist,
  displayedKey,
  tuning,
  bpm,
  showMetronome,
  setShowMetronome,
  showKeyNotes,
  showTuningNotes,
  setShowKeyNotes,
  setShowTuningNotes,
}: Props) {
  const titleRef = useRef<HTMLHeadingElement>(null);
  const sourceLink = safeSourceLink(activeSong.source_url);
  useEffect(() => {
    const title = titleRef.current;
    const container = title?.parentElement;
    if (!title || !container) return;
    const fit = () => {
      title.className = "song-page-title-large";
      if (title.scrollWidth > title.clientWidth) {
        title.className = "song-page-title-small";
        if (title.scrollWidth > title.clientWidth) title.className = "song-page-title-wrapped";
      }
    };
    const observer = new ResizeObserver(fit);
    observer.observe(container);
    fit();
    document.fonts.ready.then(fit);
    return () => observer.disconnect();
  }, [activeSong.title]);
  return (
    <section className="song-page-hero" aria-label="Song details">
      <button className="song-page-back" onClick={onBack} aria-label="Back">
        &#8249;
      </button>
      <div className="song-page-hero-actions">{actions}</div>
      <SongCover title={activeSong.title} url={activeSong.album_cover_url} />
      <div className="song-page-hero-info">
        <button
          type="button"
          className="song-page-artist"
          onClick={() => onArtist(activeSong.artist)}
        >
          {activeSong.artist}
        </button>
        <h1 ref={titleRef}>{activeSong.title}</h1>
        <div className="song-page-info-line">
          <div className="song-meta">
            {displayedKey && (
              <button
                className="key-notes-trigger key-meta-pill"
                aria-expanded={showKeyNotes}
                onClick={() => setShowKeyNotes((value) => !value)}
              >
                Key {displayedKey}
              </button>
            )}
            <button type="button" className="key-notes-trigger key-meta-pill" aria-expanded={showMetronome} aria-controls="song-metronome" onClick={() => setShowMetronome((value) => !value)}>
              {bpm} BPM
            </button>
            {activeSong.capo != null && <span>Capo {activeSong.capo}</span>}
            {tuning && (
              <button
                className="key-notes-trigger"
                aria-expanded={showTuningNotes}
                onClick={() => setShowTuningNotes((value) => !value)}
              >
                {tuning}
              </button>
            )}
            <span>♬ {activeSong.votes ?? 0}</span>
            {sourceLink && (
              <a
                className="source-link"
                href={sourceLink.url}
                target="_blank"
                rel="noopener noreferrer"
              >
                {sourceLink.label} ↗
              </a>
            )}
          </div>
        </div>
      </div>
    </section>
  );
}
