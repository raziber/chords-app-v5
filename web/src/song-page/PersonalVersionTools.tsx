import { CloseButton } from '../SharedUI';
import { DialogBackdrop } from '../DialogBackdrop';
/** Personal version editing, restoration, and correction submission. */
import { useState, type Dispatch, type SetStateAction, type ReactNode } from "react";
import { editableSongText, sectionsFromPersonalText } from "./songPageUtils";
import type { Song } from "../types";

type Props = {
  renderMenu: (actions: (close: () => void) => ReactNode) => ReactNode;
  song: Song;
  originalSong: Song;
  viewingOriginal: boolean;
  setViewingOriginal: Dispatch<SetStateAction<boolean>>;
  onSavePersonal: (song: Song) => Promise<void>;
  onRestoreOriginal: () => Promise<void>;
  onSubmitCorrection: (song: Song) => Promise<void>;
  /** Opens the full song editor with this song; inline editor is the fallback. */
  onEditPersonalVersion?: (song: Song) => void;
};
export function PersonalVersionTools({
  renderMenu,
  song,
  originalSong,
  viewingOriginal,
  setViewingOriginal,
  onSavePersonal,
  onRestoreOriginal,
  onSubmitCorrection,
  onEditPersonalVersion,
}: Props) {
  const [editing, setEditing] = useState(false),
    [draft, setDraft] = useState(""),
    [editTitle, setEditTitle] = useState(""),
    [editArtist, setEditArtist] = useState(""),
    [message, setMessage] = useState("");
  return (
    <>
      {renderMenu((close) => <>
          <button
            type="button"
            className="song-action-version"
            onClick={() => {
              close();
              setViewingOriginal((value) => !value);
              setMessage("");
            }}
          >
            {viewingOriginal ? "Show my version" : "Show original"}
          </button>
          <button
            type="button"
            className="song-action-version"
            onClick={() => {
              close();
              if (onEditPersonalVersion) {
                onEditPersonalVersion(song);
                return;
              }
              setDraft(editableSongText(song));
              setEditTitle(song.title);
              setEditArtist(song.artist);
              setEditing(true);
              setMessage("");
            }}
          >
            Edit my version
          </button>
          {song !== originalSong && (
            <button
              type="button"
              className="song-action-version"
              onClick={() => {
                close();
                void onRestoreOriginal()
                  .then(() => {
                    setViewingOriginal(false);
                    setMessage("Personal version removed.");
                  })
                  .catch((error) =>
                    setMessage(
                      error instanceof Error ? error.message : "Could not restore the original.",
                    ),
                  );
              }}
            >
              Restore original
            </button>
          )}
          <button
            type="button"
            className="song-action-version"
            onClick={() => {
              close();
              void onSubmitCorrection(song)
                .then(() => setMessage("Correction submitted for review."))
                .catch((error) =>
                  setMessage(
                    error instanceof Error ? error.message : "Could not submit correction.",
                  ),
                );
            }}
          >
            Submit as correction
          </button>
      </>)}
      {message && <small className="personal-version-status" role="status">{message}</small>}
      {editing && (
        <DialogBackdrop close={() => setEditing(false)}>
          <section
            className="modal"
            role="dialog"
            aria-modal="true"
            aria-labelledby="personal-song-title"
            onClick={(event) => event.stopPropagation()}
          >
            <CloseButton onClick={() => setEditing(false)} label="Close editor" />
            <h2 id="personal-song-title">Edit personal version</h2>
            <label>
              Title
              <input value={editTitle} onChange={(event) => setEditTitle(event.target.value)} />
            </label>
            <label>
              Artist
              <input value={editArtist} onChange={(event) => setEditArtist(event.target.value)} />
            </label>
            <label>
              Song content
              <textarea
                rows={18}
                value={draft}
                onChange={(event) => setDraft(event.target.value)}
              />
            </label>
            <small>
              Put chord names on their own lines above lyrics. Use [Section name] to label sections.
            </small>
            <button
              type="button"
              onClick={() => {
                const edited = {
                  ...song,
                  title: editTitle.trim() || song.title,
                  artist: editArtist.trim() || song.artist,
                  sections: sectionsFromPersonalText(draft),
                  raw_content: undefined,
                };
                void onSavePersonal(edited)
                  .then(() => {
                    setViewingOriginal(false);
                    setEditing(false);
                    setMessage("Personal version saved.");
                  })
                  .catch((error) =>
                    setMessage(
                      error instanceof Error
                        ? error.message
                        : "Could not save your personal version.",
                    ),
                  );
              }}
            >
              Save personal version
            </button>
          </section>
        </DialogBackdrop>
      )}
    </>
  );
}
