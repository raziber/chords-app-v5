/** Song identity and reader controls. Renders as a 48px top bar below 1024px and inside the right rail on wide desktop. */
import { type Dispatch, type SetStateAction, type ReactNode } from "react";
import { SongCover } from "../SongCover";
import { HeartIcon, DownIcon, UpIcon } from "../icons";
import type { MetronomePresentation } from "../Metronome";
import { notesInKey } from "../music";
import type { Song } from "../types";
import packageInfo from "../../package.json";

type Props = {
  actions: ReactNode;
  activeSong: Song;
  onBack: () => void;
  onArtist: (artist: string) => void;
  displayedKey?: string;
  keyNotes?: string[];
  tuning?: string;
  bpm: number;
  showMetronome: boolean;
  setShowMetronome: Dispatch<SetStateAction<boolean>>;
  metronomePresentation?: MetronomePresentation;
  showKeyNotes: boolean;
  showTuningNotes: boolean;
  setShowKeyNotes: Dispatch<SetStateAction<boolean>>;
  setShowTuningNotes: Dispatch<SetStateAction<boolean>>;
  liked: boolean;
  onToggleLike: () => void;
  likeDisabled?: boolean;
  likeDisabledLabel?: string;
  draftLabel?: string;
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
  keyNotes,
  tuning,
  bpm,
  showMetronome,
  setShowMetronome,
  metronomePresentation = "modal",
  showKeyNotes,
  showTuningNotes,
  setShowKeyNotes,
  setShowTuningNotes,
  liked,
  onToggleLike,
  likeDisabled = false,
  likeDisabledLabel = "Save draft to like",
  draftLabel,
  steps,
  onTranspose,
  lyricsSize,
  onLyricsSize,
  lyricsRange,
  mobileToolsOpen,
  setMobileToolsOpen,
  queueControls,
}: Props) {
  const resolvedKeyNotes = keyNotes ?? (displayedKey ? notesInKey(displayedKey) : []);
  const hasKeyNotes = Boolean(displayedKey && resolvedKeyNotes.length > 0);
  const hasCapo = typeof activeSong.capo === "number" && activeSong.capo > 0;
  const summary = hasCapo ? `${displayedKey ?? "Key"} · C${activeSong.capo}` : (displayedKey ?? "Key");
  const transposeLabel = `Transpose ${steps > 0 ? "+" : ""}${steps} semitones`;
  const toggleKeyNotes = () => {
    if (hasKeyNotes) setShowKeyNotes((value) => !value);
  };
  const transposePill = (
    <div className="transpose-pill" role="group" aria-label="Transpose">
      <button type="button" aria-label="Transpose down" title="Transpose down" onClick={() => onTranspose(Math.max(-11, steps - 1))}>
        <DownIcon />
      </button>
      <button
        type="button"
        className="transpose-key"
        onClick={toggleKeyNotes}
        aria-expanded={hasKeyNotes ? showKeyNotes : undefined}
        aria-label={hasKeyNotes ? `Notes in key ${displayedKey}` : transposeLabel}
        title={hasKeyNotes ? `Notes in key ${displayedKey}` : undefined}
      >
        <output aria-label={transposeLabel}>{displayedKey ?? (steps > 0 ? `+${steps}` : steps)}</output>
      </button>
      <button type="button" aria-label="Transpose up" title="Transpose up" onClick={() => onTranspose(Math.min(11, steps + 1))}>
        <UpIcon />
      </button>
    </div>
  );
  return (
    <>
      <header className="song-page-header" aria-label="Song details">
        <button className="song-page-back" onClick={onBack} aria-label="Back">
          &#8249;
        </button>
        <SongCover title={activeSong.title} artist={activeSong.artist} url={activeSong.album_cover_url} />
        <div className="song-page-header-id">
          <h1>{activeSong.title}</h1>
          {draftLabel && <span className="meta-badge is-draft song-page-draft-badge">{draftLabel}</span>}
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
          {transposePill}
          {hasCapo && (
            <span className="header-chip" aria-label={`Capo ${activeSong.capo}`}>
              Capo {activeSong.capo}
            </span>
          )}
          <div className="header-chip" role="group" aria-label="Lyric size">
            <button type="button" aria-label="Decrease lyric size" disabled={lyricsSize <= lyricsRange.min} onClick={() => onLyricsSize(lyricsSize - 1)}>A−</button>
            <button type="button" aria-label="Increase lyric size" disabled={lyricsSize >= lyricsRange.max} onClick={() => onLyricsSize(lyricsSize + 1)}>A+</button>
          </div>
          <button
            type="button"
            className={`header-chip${liked && !likeDisabled ? " liked" : ""}`}
            disabled={likeDisabled}
            title={likeDisabled ? likeDisabledLabel : undefined}
            onClick={likeDisabled ? undefined : onToggleLike}
            aria-label={likeDisabled ? likeDisabledLabel : liked ? "Unlike song" : "Like song"}
          >
            <HeartIcon filled={liked && !likeDisabled} />
          </button>
          <button
            type="button"
            className="header-chip key-notes-trigger metronome-trigger"
            aria-haspopup={metronomePresentation === "modal" ? "dialog" : undefined}
            aria-expanded={showMetronome}
            aria-controls={showMetronome ? "song-metronome" : undefined}
            onClick={() => setShowMetronome((value) => !value)}
          >
            {bpm} BPM
          </button>
          {tuning && (
            <button
              type="button"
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
          {transposePill}
          {hasCapo && (
            <span className="header-chip" aria-label={`Capo ${activeSong.capo}`}>
              Capo {activeSong.capo}
            </span>
          )}
          <button type="button" className="header-chip" aria-label="Decrease lyric size" disabled={lyricsSize <= lyricsRange.min} onClick={() => onLyricsSize(lyricsSize - 1)}>A−</button>
          <button type="button" className="header-chip" aria-label="Increase lyric size" disabled={lyricsSize >= lyricsRange.max} onClick={() => onLyricsSize(lyricsSize + 1)}>A+</button>
          <button
            type="button"
            className={`header-chip${liked && !likeDisabled ? " liked" : ""}`}
            disabled={likeDisabled}
            title={likeDisabled ? likeDisabledLabel : undefined}
            onClick={likeDisabled ? undefined : onToggleLike}
            aria-label={likeDisabled ? likeDisabledLabel : liked ? "Unlike song" : "Like song"}
          >
            <HeartIcon filled={liked && !likeDisabled} />
          </button>
          <button
            type="button"
            className="header-chip metronome-trigger"
            aria-haspopup={metronomePresentation === "modal" ? "dialog" : undefined}
            aria-expanded={showMetronome}
            aria-controls={showMetronome ? "song-metronome" : undefined}
            onClick={() => setShowMetronome((value) => !value)}
          >
            {bpm} BPM
          </button>
        </div>
      )}
      {showKeyNotes && hasKeyNotes && (
        <div className="key-notes song-header-key-notes" aria-label={`Notes in ${displayedKey}`}>
          <small>Notes in {displayedKey}</small>
          <strong>{resolvedKeyNotes.join("  ·  ")}</strong>
        </div>
      )}
    </>
  );
}
