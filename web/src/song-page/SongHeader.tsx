/** Minimal sticky song control bar below 1024px and compact right-rail controls header on wide desktop. */
import { type Dispatch, type SetStateAction, type ReactNode } from "react";
import { HeartIcon, DownIcon, UpIcon } from "../icons";
import type { MetronomePresentation } from "../Metronome";
import { notesInKey } from "../music";
import type { Song } from "../types";

/** Signed transpose amount shown beside the key, empty at the original key. */
export function transposeStepsLabel(steps: number): string {
  return steps === 0 ? "" : steps > 0 ? `+${steps}` : `${steps}`;
}

/** Compact font-size stepper rendered inside the song-page context menu. */
export function SongFontSizeControl({
  lyricsSize,
  lyricsRange,
  onLyricsSize,
}: {
  lyricsSize: number;
  lyricsRange: { min: number; max: number };
  onLyricsSize: (value: number) => void;
}) {
  const clamp = (value: number) => Math.max(lyricsRange.min, Math.min(lyricsRange.max, value));
  return (
    <div className="song-action-font-size" role="group" aria-label="Font size">
      <span className="song-action-font-size-label">Font size</span>
      <div className="song-action-font-size-controls">
        <button
          type="button"
          className="song-action-font-size-btn"
          aria-label="Decrease font size"
          title="Decrease font size"
          disabled={lyricsSize <= lyricsRange.min}
          onClick={() => onLyricsSize(clamp(lyricsSize - 1))}
        >
          A−
        </button>
        <output className="song-action-font-size-value" aria-label={`Font size ${lyricsSize}px`}>
          {lyricsSize}px
        </output>
        <button
          type="button"
          className="song-action-font-size-btn"
          aria-label="Increase font size"
          title="Increase font size"
          disabled={lyricsSize >= lyricsRange.max}
          onClick={() => onLyricsSize(clamp(lyricsSize + 1))}
        >
          A+
        </button>
      </div>
    </div>
  );
}

type Props = {
  actions: ReactNode;
  activeSong: Song;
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
  queueControls?: ReactNode;
};

export function SongHeader({
  actions,
  activeSong,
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
  queueControls,
}: Props) {
  const resolvedKeyNotes = keyNotes ?? (displayedKey ? notesInKey(displayedKey) : []);
  const hasKeyNotes = Boolean(displayedKey && resolvedKeyNotes.length > 0);
  const hasCapo = typeof activeSong.capo === "number" && activeSong.capo > 0;
  const transposeLabel = `Transpose ${steps > 0 ? "+" : ""}${steps} semitones`;
  const toggleKeyNotes = () => {
    if (hasKeyNotes) setShowKeyNotes((value) => !value);
  };
  return (
    <>
      <header className="song-page-header" aria-label="Song controls">
        <div className="song-page-header-controls">
          <div className="transpose-pill" role="group" aria-label="Transpose" dir="ltr">
            <button
              type="button"
              aria-label="Transpose down"
              title="Transpose down"
              disabled={steps <= -11}
              onClick={() => onTranspose(Math.max(-11, steps - 1))}
            >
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
              <output aria-label={transposeLabel}>
                {displayedKey ?? (steps > 0 ? `+${steps}` : steps)}
              </output>
              {displayedKey && steps !== 0 && (
                <span className="transpose-steps" aria-hidden="true">
                  {transposeStepsLabel(steps)}
                </span>
              )}
            </button>
            <button
              type="button"
              aria-label="Transpose up"
              title="Transpose up"
              disabled={steps >= 11}
              onClick={() => onTranspose(Math.min(11, steps + 1))}
            >
              <UpIcon />
            </button>
          </div>
          {hasCapo && (
            <span className="header-chip header-capo-chip" aria-label={`Capo ${activeSong.capo}`}>
              Capo {activeSong.capo}
            </span>
          )}
          <button
            type="button"
            className="header-chip key-notes-trigger metronome-trigger"
            aria-label={`Metronome, ${bpm} BPM`}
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
              className="header-chip key-notes-trigger header-tuning-chip"
              aria-label={`Tuning ${tuning}`}
              aria-expanded={showTuningNotes}
              onClick={() => setShowTuningNotes((value) => !value)}
            >
              {tuning}
            </button>
          )}
          {draftLabel && (
            <span className="meta-badge is-draft song-page-draft-badge">{draftLabel}</span>
          )}
        </div>
        <div className="song-page-header-right">
          <button
            type="button"
            className={`header-chip header-like-button${liked && !likeDisabled ? " liked" : ""}`}
            disabled={likeDisabled}
            title={likeDisabled ? likeDisabledLabel : liked ? "Unlike song" : "Like song"}
            onClick={likeDisabled ? undefined : onToggleLike}
            aria-pressed={likeDisabled ? undefined : liked}
            aria-label={likeDisabled ? likeDisabledLabel : liked ? "Unlike song" : "Like song"}
          >
            <HeartIcon filled={liked && !likeDisabled} />
          </button>
          {queueControls}
          <div className="song-page-hero-actions">{actions}</div>
        </div>
      </header>
      {showKeyNotes && hasKeyNotes && (
        <div className="key-notes song-header-key-notes" aria-label={`Notes in ${displayedKey}`}>
          <small>Notes in {displayedKey}</small>
          <strong>{resolvedKeyNotes.join("  ·  ")}</strong>
        </div>
      )}
    </>
  );
}
