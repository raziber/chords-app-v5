/** Compact song identity bar. The lyrics stay the primary surface under this 48px header. */
import { type Dispatch, type SetStateAction, type ReactNode } from "react";
import { SongCover } from "../SongCover";
import { HeartIcon, DownIcon, UpIcon } from "../icons";
import type { Song } from "../types";
import packageInfo from "../../package.json";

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
  liked: boolean;
  onToggleLike: () => void;
  steps: number;
  onTranspose: (next: number) => void;
  lyricsSize: number;
  onLyricsSize: (value: number) => void;
  lyricsRange: { min: number; max: number };
  mobileToolsOpen: boolean;
  setMobileToolsOpen: Dispatch<SetStateAction<boolean>>;
  queueControls?: ReactNode;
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
  liked,
  onToggleLike,
  steps,
  onTranspose,
  lyricsSize,
  onLyricsSize,
  lyricsRange,
  mobileToolsOpen,
  setMobileToolsOpen,
  queueControls,
}: Props) {
  const capoLabel = activeSong.capo ? `C${activeSong.capo}` : "Off";
  const summary = `${displayedKey ?? "Key"} · ${capoLabel}`;
  return (
    <>
      <header className="song-page-header" aria-label="Song details">
        <button className="song-page-back" onClick={onBack} aria-label="Back">
          &#8249;
        </button>
        <SongCover title={activeSong.title} artist={activeSong.artist} url={activeSong.album_cover_url} />
        <div className="song-page-header-id">
          <h1>{activeSong.title}</h1>
          <span className="header-sep" aria-hidden="true">·</span>
          <button
            type="button"
            className="song-page-artist"
            onClick={() => onArtist(activeSong.artist)}
          >
            {activeSong.artist}
          </button>
        </div>
        <div className="song-page-header-controls">
          {queueControls}
          <div className="transpose-pill" role="group" aria-label="Transpose">
            <button type="button" aria-label="Transpose down" title="Transpose down" onClick={() => onTranspose(Math.max(-11, steps - 1))}>
              <DownIcon />
            </button>
            <button type="button" onClick={() => onTranspose(0)} aria-label={displayedKey ? `Reset transpose, key ${displayedKey}` : "Reset transpose"} title="Reset transpose">
              <output aria-label={`Transpose ${steps > 0 ? "+" : ""}${steps} semitones`}>{displayedKey ?? (steps > 0 ? `+${steps}` : steps)}</output>
            </button>
            <button type="button" aria-label="Transpose up" title="Transpose up" onClick={() => onTranspose(Math.min(11, steps + 1))}>
              <UpIcon />
            </button>
            <button type="button" aria-label="Reset transpose" title="Reset transpose" disabled={steps === 0} onClick={() => onTranspose(0)}>
              ↺
            </button>
          </div>
          {displayedKey && (
            <button
              className="header-chip key-notes-trigger key-meta-pill"
              aria-expanded={showKeyNotes}
              onClick={() => setShowKeyNotes((value) => !value)}
            >
              Key {displayedKey}
            </button>
          )}
          <span className="header-chip" aria-label={activeSong.capo != null ? `Capo ${activeSong.capo}` : "Capo off"}>
            Capo {activeSong.capo ? activeSong.capo : "Off"}
          </span>
          <div className="header-chip" role="group" aria-label="Lyric size">
            <button type="button" aria-label="Decrease lyric size" disabled={lyricsSize <= lyricsRange.min} onClick={() => onLyricsSize(lyricsSize - 1)}>A−</button>
            <button type="button" aria-label="Increase lyric size" disabled={lyricsSize >= lyricsRange.max} onClick={() => onLyricsSize(lyricsSize + 1)}>A+</button>
          </div>
          <button
            className={`header-chip${liked ? " liked" : ""}`}
            onClick={onToggleLike}
            aria-label={liked ? "Unlike song" : "Like song"}
          >
            <HeartIcon filled={liked} />
          </button>
          <button type="button" className="header-chip key-notes-trigger" aria-expanded={showMetronome} aria-controls="song-metronome" onClick={() => setShowMetronome((value) => !value)}>
            {bpm} BPM
          </button>
          {tuning && (
            <button
              className="header-chip key-notes-trigger"
              aria-expanded={showTuningNotes}
              onClick={() => setShowTuningNotes((value) => !value)}
            >
              {tuning}
            </button>
          )}
        </div>
        <button
          type="button"
          className="song-page-mobile-summary"
          aria-expanded={mobileToolsOpen}
          onClick={() => setMobileToolsOpen((value) => !value)}
        >
          {summary} ▾
        </button>
        <small className="app-version" aria-label={`Version ${packageInfo.version}`}>v{packageInfo.version}</small>
        <div className="song-page-hero-actions">{actions}</div>
      </header>
      {mobileToolsOpen && (
        <div className="song-page-mobile-toolbar" aria-label="Song controls">
          {queueControls}
          <div className="transpose-pill" role="group" aria-label="Transpose">
            <button type="button" aria-label="Transpose down" title="Transpose down" onClick={() => onTranspose(Math.max(-11, steps - 1))}>
              <DownIcon />
            </button>
            <button type="button" onClick={() => onTranspose(0)} aria-label="Reset transpose" title="Reset transpose">
              <output aria-label={`Transpose ${steps > 0 ? "+" : ""}${steps} semitones`}>{displayedKey ?? (steps > 0 ? `+${steps}` : steps)}</output>
            </button>
            <button type="button" aria-label="Transpose up" title="Transpose up" onClick={() => onTranspose(Math.min(11, steps + 1))}>
              <UpIcon />
            </button>
          </div>
          <span className="header-chip">Capo {activeSong.capo ? activeSong.capo : "Off"}</span>
          <button type="button" className="header-chip" aria-label="Decrease lyric size" disabled={lyricsSize <= lyricsRange.min} onClick={() => onLyricsSize(lyricsSize - 1)}>A−</button>
          <button type="button" className="header-chip" aria-label="Increase lyric size" disabled={lyricsSize >= lyricsRange.max} onClick={() => onLyricsSize(lyricsSize + 1)}>A+</button>
          <button className={`header-chip${liked ? " liked" : ""}`} onClick={onToggleLike} aria-label={liked ? "Unlike song" : "Like song"}>
            <HeartIcon filled={liked} />
          </button>
          <button type="button" className="header-chip" aria-expanded={showMetronome} aria-controls="song-metronome" onClick={() => setShowMetronome((value) => !value)}>
            {bpm} BPM
          </button>
        </div>
      )}
    </>
  );
}
