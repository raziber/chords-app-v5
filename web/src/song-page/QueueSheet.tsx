/**
 * Accessible, responsive Queue overlay: bottom sheet on mobile, docked panel on desktop.
 *
 * Separates Now Playing, drag-reorderable Up Next (with keyboard handle reordering),
 * and vertical compact Recently Played with drag-to-queue and one-tap append controls.
 */
import { useEffect, useRef, useState } from "react";
import { CloseIcon, PlusIcon } from "../icons";
import { lockPageScroll } from "../SongActionsMenu";
import { SongCover } from "../SongCover";
import type { SongQueue } from "../songQueue";
import type { Song } from "../types";
import "../queue.css";

export type QueueIndexedSong = { song: Song; index: number };

export type QueueDisplaySections = {
  nowPlaying: QueueIndexedSong | null;
  upNext: QueueIndexedSong[];
  recentlyPlayed: QueueIndexedSong[];
  minReorderIndex: number;
};

type QueueDragSource =
  | { kind: "up-next"; index: number }
  | { kind: "history"; index: number };

type QueueDropTarget =
  | { kind: "row"; index: number; after: boolean }
  | { kind: "list-end" };

/** Splits queue state into Now Playing, Up Next, and newest-first Recently Played. */
export function partitionQueueForDisplay(queue: SongQueue): QueueDisplaySections {
  const hasCurrent = queue.currentIndex >= 0 && queue.currentIndex < queue.songs.length;
  const nowPlaying: QueueIndexedSong | null = hasCurrent
    ? { song: queue.songs[queue.currentIndex], index: queue.currentIndex }
    : null;
  const upNextStart = hasCurrent ? queue.currentIndex + 1 : 0;
  const upNext = queue.songs
    .slice(upNextStart)
    .map((song, offset) => ({ song, index: upNextStart + offset }));
  const recentlyPlayed = [...queue.history]
    .reverse()
    .map((song, offset) => ({ song, index: queue.history.length - 1 - offset }));
  return { nowPlaying, upNext, recentlyPlayed, minReorderIndex: upNextStart };
}

/**
 * Computes the destination index for `reorder(fromIndex, toIndex)` when dropping
 * before or after `targetIndex`, clamped to the reorderable Up Next slice.
 */
export function resolveQueueDropIndex(
  fromIndex: number,
  targetIndex: number,
  placeAfter: boolean,
  minIndex: number,
  maxIndex: number,
): number {
  if (minIndex > maxIndex || fromIndex === targetIndex) return fromIndex;
  let destination = placeAfter ? targetIndex + 1 : targetIndex;
  if (fromIndex < destination) destination -= 1;
  return Math.max(minIndex, Math.min(maxIndex, destination));
}

/**
 * Computes the insertion index when dropping a Recently Played song before or
 * after an Up Next row, clamped to `[minIndex, maxInsertIndex]`.
 */
export function resolveQueueHistoryDropIndex(
  targetIndex: number,
  placeAfter: boolean,
  minIndex: number,
  maxInsertIndex: number,
): number {
  const destination = placeAfter ? targetIndex + 1 : targetIndex;
  return Math.max(minIndex, Math.min(maxInsertIndex, destination));
}

/** Computes the next index for keyboard arrow reordering within `[minIndex, maxIndex]`. */
export function resolveQueueKeyboardReorder(
  key: string,
  index: number,
  minIndex: number,
  maxIndex: number,
): number | null {
  if (key === "ArrowUp" && index > minIndex) return index - 1;
  if (key === "ArrowDown" && index < maxIndex) return index + 1;
  return null;
}

const sameQueueSong = (left: Song, right: Song) =>
  left.id === right.id && left.source_url === right.source_url;

export function QueueSheet({
  queue,
  move,
  restore,
  remove,
  reorder,
  addFromHistory,
  clear,
  close,
}: {
  queue: SongQueue;
  move: (index: number) => void;
  restore: (index: number) => void;
  remove: (index: number) => void;
  reorder: (from: number, to: number) => void;
  addFromHistory?: (historyIndex: number, targetIndex?: number) => void;
  clear: () => void;
  close: () => void;
}) {
  const { nowPlaying, upNext, recentlyPlayed, minReorderIndex } =
    partitionQueueForDisplay(queue);
  const [closing, setClosing] = useState(false);
  const [dragSource, setDragSource] = useState<QueueDragSource | null>(null);
  const [dropTarget, setDropTarget] = useState<QueueDropTarget | null>(null);
  const closingRef = useRef(false);
  const sheet = useRef<HTMLElement>(null);
  const handleRefs = useRef(new Map<number, HTMLButtonElement>());
  const pendingFocusIndex = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();

  const dismiss = (afterClose: () => void = close) => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      afterClose();
      return;
    }
    setClosing(true);
    timer.current = setTimeout(afterClose, 200);
  };

  useEffect(() => {
    if (pendingFocusIndex.current === null) return;
    const target = handleRefs.current.get(pendingFocusIndex.current);
    pendingFocusIndex.current = null;
    target?.focus();
  }, [queue.songs]);

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const unlock = lockPageScroll(document.body, window);
    sheet.current?.querySelector<HTMLElement>("button:not([disabled])")?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        dismiss();
      }
      if (event.key !== "Tab" || !sheet.current) return;
      const targets = Array.from(
        sheet.current.querySelectorAll<HTMLElement>(
          'button:not([disabled]), [href], input:not([disabled]), [tabindex]:not([tabindex="-1"])',
        ),
      );
      const first = targets[0],
        last = targets[targets.length - 1];
      if (!first) {
        event.preventDefault();
        sheet.current.focus();
      } else if (
        event.shiftKey &&
        (document.activeElement === first || !sheet.current.contains(document.activeElement))
      ) {
        event.preventDefault();
        last.focus();
      } else if (
        !event.shiftKey &&
        (document.activeElement === last || !sheet.current.contains(document.activeElement))
      ) {
        event.preventDefault();
        first.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown);
    return () => {
      clearTimeout(timer.current);
      document.removeEventListener("keydown", onKeyDown);
      unlock();
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  const clearDragState = () => {
    setDragSource(null);
    setDropTarget(null);
  };

  const commitRowDrop = (targetIndex: number, after: boolean) => {
    if (!dragSource) return;
    if (dragSource.kind === "up-next") {
      const target = resolveQueueDropIndex(
        dragSource.index,
        targetIndex,
        after,
        minReorderIndex,
        queue.songs.length - 1,
      );
      clearDragState();
      if (target !== dragSource.index) reorder(dragSource.index, target);
      return;
    }
    const historySong = queue.history[dragSource.index];
    const existingIndex = historySong
      ? queue.songs.findIndex((item) => sameQueueSong(item, historySong))
      : -1;
    const destination =
      existingIndex >= minReorderIndex
        ? resolveQueueDropIndex(
            existingIndex,
            targetIndex,
            after,
            minReorderIndex,
            queue.songs.length - 1,
          )
        : resolveQueueHistoryDropIndex(targetIndex, after, minReorderIndex, queue.songs.length);
    const historyIndex = dragSource.index;
    clearDragState();
    addFromHistory?.(historyIndex, destination);
  };

  const commitListEndDrop = () => {
    if (dragSource?.kind !== "history") {
      clearDragState();
      return;
    }
    const historyIndex = dragSource.index;
    clearDragState();
    addFromHistory?.(historyIndex);
  };

  const handleKeyboardReorder = (key: string, index: number) => {
    const nextIndex = resolveQueueKeyboardReorder(
      key,
      index,
      minReorderIndex,
      queue.songs.length - 1,
    );
    if (nextIndex === null) return false;
    pendingFocusIndex.current = nextIndex;
    reorder(index, nextIndex);
    return true;
  };

  const canClearUpNext = upNext.length > 0 || (nowPlaying !== null && queue.fallbackSongs.length > 0);
  const subtitle = queue.source && queue.source !== "Queue" && queue.source !== "Your queue"
    ? queue.source
    : undefined;
  const draggingHistory = dragSource?.kind === "history";
  const isDropEnd = dropTarget?.kind === "list-end";

  return (
    <div
      className={`modal-backdrop queue-backdrop${closing ? " is-closing" : ""}`}
      onClick={() => dismiss()}
    >
      <section
        ref={sheet}
        tabIndex={-1}
        className="queue-sheet"
        role="dialog"
        aria-modal="true"
        aria-labelledby="queue-title"
        onClick={(event) => event.stopPropagation()}
      >
        <div className="queue-sheet-handle" aria-hidden="true" />
        <header className="queue-header">
          <div className="queue-header-title">
            <h2 id="queue-title">Queue</h2>
            {subtitle && <span className="queue-source-label">{subtitle}</span>}
          </div>
          <button
            type="button"
            className="queue-close-btn"
            aria-label="Close queue"
            onClick={() => dismiss()}
          >
            <CloseIcon />
          </button>
        </header>

        <div className="queue-body">
          {nowPlaying && (
            <section className="queue-section" aria-labelledby="queue-now-playing-title">
              <div className="queue-section-head">
                <div className="queue-section-label">
                  <span className="queue-live-dot" aria-hidden="true" />
                  <h3 id="queue-now-playing-title">Now playing</h3>
                </div>
              </div>
              <div className="queue-now-playing">
                <button
                  type="button"
                  className="queue-song-trigger"
                  onClick={() => dismiss(() => move(nowPlaying.index))}
                >
                  <SongCover
                    title={nowPlaying.song.title}
                    artist={nowPlaying.song.artist}
                    url={nowPlaying.song.album_cover_url}
                  />
                  <span className="queue-song-text">
                    <strong>{nowPlaying.song.title}</strong>
                    <small>{nowPlaying.song.artist}</small>
                  </span>
                </button>
                <button
                  type="button"
                  className="queue-icon-btn queue-remove-btn"
                  aria-label={`Remove ${nowPlaying.song.title}`}
                  onClick={() => remove(nowPlaying.index)}
                >
                  <CloseIcon />
                </button>
              </div>
            </section>
          )}

          <section
            className="queue-section"
            aria-labelledby="queue-up-next-title"
            onDragOver={(event) => {
              if (!draggingHistory) return;
              event.preventDefault();
              event.dataTransfer.dropEffect = "copy";
              if (event.target === event.currentTarget) {
                setDropTarget({ kind: "list-end" });
              }
            }}
            onDrop={(event) => {
              if (!draggingHistory) return;
              event.preventDefault();
              commitListEndDrop();
            }}
          >
            <div className="queue-section-head">
              <div className="queue-section-label">
                <h3 id="queue-up-next-title">Up next</h3>
                {upNext.length > 0 && <span className="queue-count">{upNext.length}</span>}
              </div>
              {canClearUpNext && (
                <button type="button" className="queue-clear-btn" onClick={() => clear()}>
                  Clear
                </button>
              )}
            </div>

            {upNext.length === 0 ? (
              <div
                className={`queue-empty${draggingHistory && isDropEnd ? " is-drop-active" : ""}`}
                onDragOver={(event) => {
                  if (!draggingHistory) return;
                  event.preventDefault();
                  event.stopPropagation();
                  event.dataTransfer.dropEffect = "copy";
                  setDropTarget({ kind: "list-end" });
                }}
                onDrop={(event) => {
                  if (!draggingHistory) return;
                  event.preventDefault();
                  event.stopPropagation();
                  commitListEndDrop();
                }}
              >
                {draggingHistory
                  ? "Drop here to add to Up next."
                  : nowPlaying
                    ? "No songs queued next. Use the menu on any song to add it here."
                    : "Your queue is empty. Use the menu on any song to add it to Up next."}
              </div>
            ) : (
              <ol className={`queue-up-next-list${draggingHistory && isDropEnd ? " is-drop-end" : ""}`}>
                {upNext.map(({ song, index }) => {
                  const canDrag = upNext.length > 1;
                  const isDragging = dragSource?.kind === "up-next" && dragSource.index === index;
                  const isSelfTarget = isDragging;
                  const isDropBefore =
                    dropTarget?.kind === "row" &&
                    dropTarget.index === index &&
                    !dropTarget.after &&
                    !isSelfTarget;
                  const isDropAfter =
                    dropTarget?.kind === "row" &&
                    dropTarget.index === index &&
                    dropTarget.after &&
                    !isSelfTarget;
                  return (
                    <li
                      key={`${song.id}-${song.source_url ?? ""}-${index}`}
                      className={`queue-row${isDragging ? " is-dragging" : ""}${isDropBefore ? " is-drop-before" : ""}${isDropAfter ? " is-drop-after" : ""}`}
                      draggable={canDrag}
                      onKeyDown={(event) => {
                        if (!canDrag || !event.altKey) return;
                        if (handleKeyboardReorder(event.key, index)) {
                          event.preventDefault();
                        }
                      }}
                      onDragStart={(event) => {
                        if (!canDrag) return;
                        event.dataTransfer.effectAllowed = "move";
                        event.dataTransfer.setData("text/plain", String(index));
                        setDragSource({ kind: "up-next", index });
                        setDropTarget(null);
                      }}
                      onDragOver={(event) => {
                        if (!dragSource) return;
                        if (dragSource.kind === "up-next" && dragSource.index === index) return;
                        event.preventDefault();
                        event.stopPropagation();
                        event.dataTransfer.dropEffect =
                          dragSource.kind === "history" ? "copy" : "move";
                        const bounds = event.currentTarget.getBoundingClientRect();
                        const after = event.clientY > bounds.top + bounds.height / 2;
                        setDropTarget((current) =>
                          current?.kind === "row" &&
                          current.index === index &&
                          current.after === after
                            ? current
                            : { kind: "row", index, after },
                        );
                      }}
                      onDrop={(event) => {
                        event.preventDefault();
                        event.stopPropagation();
                        if (!dragSource) return;
                        const bounds = event.currentTarget.getBoundingClientRect();
                        const after = event.clientY > bounds.top + bounds.height / 2;
                        commitRowDrop(index, after);
                      }}
                      onDragEnd={clearDragState}
                    >
                      {canDrag && (
                        <button
                          type="button"
                          ref={(node) => {
                            if (node) handleRefs.current.set(index, node);
                            else handleRefs.current.delete(index);
                          }}
                          className="queue-drag-handle"
                          aria-label={`Reorder ${song.title}, use Up or Down arrow keys`}
                          title="Drag or use Up/Down arrows to reorder"
                          onKeyDown={(event) => {
                            if (handleKeyboardReorder(event.key, index)) {
                              event.preventDefault();
                            }
                          }}
                        >
                          ⠿
                        </button>
                      )}
                      <button
                        type="button"
                        className="queue-song-trigger"
                        onClick={() => dismiss(() => move(index))}
                      >
                        <SongCover
                          title={song.title}
                          artist={song.artist}
                          url={song.album_cover_url}
                        />
                        <span className="queue-song-text">
                          <strong>{song.title}</strong>
                          <small>{song.artist}</small>
                        </span>
                      </button>
                      <div className="queue-row-actions">
                        <button
                          type="button"
                          className="queue-icon-btn queue-remove-btn"
                          aria-label={`Remove ${song.title}`}
                          onClick={() => remove(index)}
                        >
                          <CloseIcon />
                        </button>
                      </div>
                    </li>
                  );
                })}
              </ol>
            )}
          </section>

          {recentlyPlayed.length > 0 && (
            <section className="queue-section" aria-labelledby="queue-history-title">
              <div className="queue-section-head">
                <div className="queue-section-label">
                  <h3 id="queue-history-title">Recently played</h3>
                  <span className="queue-count">{recentlyPlayed.length}</span>
                </div>
              </div>
              <ul className="queue-history-list">
                {recentlyPlayed.map(({ song, index }) => {
                  const isDragging =
                    dragSource?.kind === "history" && dragSource.index === index;
                  return (
                    <li
                      key={`${song.id}-${song.source_url ?? ""}-${index}`}
                      className={`queue-history-row${isDragging ? " is-dragging" : ""}`}
                      draggable
                      onDragStart={(event) => {
                        event.dataTransfer.effectAllowed = "copyMove";
                        event.dataTransfer.setData("text/plain", `history:${index}`);
                        setDragSource({ kind: "history", index });
                        setDropTarget(null);
                      }}
                      onDragEnd={clearDragState}
                    >
                      <span
                        className="queue-drag-handle"
                        aria-hidden="true"
                        title="Drag into queue"
                      >
                        ⠿
                      </span>
                      <button
                        type="button"
                        className="queue-history-item"
                        onClick={() => dismiss(() => restore(index))}
                      >
                        <SongCover
                          title={song.title}
                          artist={song.artist}
                          url={song.album_cover_url}
                        />
                        <span className="queue-song-text">
                          <strong>{song.title}</strong>
                          <small>{song.artist}</small>
                        </span>
                      </button>
                      <button
                        type="button"
                        className="queue-icon-btn queue-add-btn"
                        aria-label={`Add ${song.title} to queue`}
                        title="Add to queue"
                        onClick={() => addFromHistory?.(index)}
                      >
                        <PlusIcon />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </div>
      </section>
    </div>
  );
}
