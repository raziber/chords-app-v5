/**
 * Accessible, responsive Queue overlay: bottom sheet on mobile, docked panel on desktop.
 *
 * Separates Now Playing, drag-reorderable Up Next (HTML5 DnD on desktop, pointer
 * handle-drag and long-press drag with autoscroll on touch devices, plus keyboard
 * handle reordering), and vertical compact Recently Played with drag-to-queue and
 * one-tap append controls.
 */
import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { CloseIcon, PlusIcon } from "../icons";
import { lockPageScroll, shouldDismissSheetDrag } from "../SongActionsMenu";
import { claimSheetDragTouch } from "../sheetDrag";
import { SongCover } from "../SongCover";
import { queueEntryKey, type SongQueue } from "../songQueue";
import type { Song } from "../types";
import "../queue.css";

export const QUEUE_LONG_PRESS_MS = 320;
export const QUEUE_LONG_PRESS_SLOP = 8;
export const QUEUE_AUTOSCROLL_EDGE = 56;
export const QUEUE_AUTOSCROLL_MAX_STEP = 12;
/** Swipe-down distance on the sheet handle/header that closes the queue. */
export const QUEUE_SHEET_DISMISS_DISTANCE = 80;
/** Downward flick velocity (px/ms) that dismisses even on a short drag. */
export const QUEUE_SHEET_FLICK_VELOCITY = 0.55;

/** Whether a sheet drag release should dismiss: far enough, or flicked down. */
export function shouldDismissQueueSheet(distance: number, velocity: number): boolean {
  return shouldDismissSheetDrag(distance) || (velocity > QUEUE_SHEET_FLICK_VELOCITY && distance > 24);
}

export type QueueIndexedSong = { song: Song; index: number };

export type QueueDisplaySections = {
  nowPlaying: QueueIndexedSong | null;
  upNext: QueueIndexedSong[];
  recentlyPlayed: QueueIndexedSong[];
  minReorderIndex: number;
};

export type QueueRowRect = { index: number; top: number; height: number };

type QueueDragSource =
  | { kind: "up-next"; index: number }
  | { kind: "history"; index: number };

export type QueueDropTarget =
  | { kind: "row"; index: number; after: boolean }
  | { kind: "list-end" };

type TouchDragVisual = {
  source: QueueDragSource;
  song: Song;
  clientY: number;
  offsetY: number;
  left: number;
  width: number;
};

type TouchDragSession = {
  pointerId: number;
  source: QueueDragSource;
  song: Song;
  startX: number;
  startY: number;
  latestY: number;
  offsetY: number;
  left: number;
  width: number;
  active: boolean;
  dropTarget: QueueDropTarget | null;
  longPressTimer?: ReturnType<typeof setTimeout>;
  rafId?: number;
  cleanup: () => void;
};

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

/**
 * Resolves the active drop target from a pointer Y coordinate and the live
 * Up Next row rectangles (or empty-list drop zone when dragging from history).
 */
export function resolvePointerDropTarget(
  clientY: number,
  rows: readonly QueueRowRect[],
  sourceKind: "up-next" | "history",
  emptyZone?: { top: number; bottom: number } | null,
): QueueDropTarget | null {
  if (rows.length === 0) {
    if (
      sourceKind === "history" &&
      emptyZone &&
      clientY >= emptyZone.top - 24 &&
      clientY <= emptyZone.bottom + 24
    ) {
      return { kind: "list-end" };
    }
    return null;
  }
  if (clientY <= rows[0].top + rows[0].height / 2) {
    return { kind: "row", index: rows[0].index, after: false };
  }
  const last = rows[rows.length - 1];
  if (clientY >= last.top + last.height / 2) {
    return { kind: "row", index: last.index, after: true };
  }
  for (let i = 0; i < rows.length; i += 1) {
    const row = rows[i];
    const mid = row.top + row.height / 2;
    if (clientY < row.top + row.height) {
      return { kind: "row", index: row.index, after: clientY > mid };
    }
    const next = rows[i + 1];
    if (next && clientY < next.top) {
      return { kind: "row", index: row.index, after: true };
    }
  }
  return { kind: "row", index: last.index, after: true };
}

/**
 * Computes the per-frame vertical scroll delta while pointer-dragging near the
 * top or bottom edge of the scrollable queue body.
 */
export function computeDragAutoScrollDelta(
  clientY: number,
  containerTop: number,
  containerBottom: number,
  edgeSize = QUEUE_AUTOSCROLL_EDGE,
  maxStep = QUEUE_AUTOSCROLL_MAX_STEP,
): number {
  if (containerBottom <= containerTop || edgeSize <= 0) return 0;
  if (clientY < containerTop + edgeSize) {
    const ratio = Math.min(1, Math.max(0, (containerTop + edgeSize - clientY) / edgeSize));
    return -Math.ceil(ratio * maxStep);
  }
  if (clientY > containerBottom - edgeSize) {
    const ratio = Math.min(1, Math.max(0, (clientY - (containerBottom - edgeSize)) / edgeSize));
    return Math.ceil(ratio * maxStep);
  }
  return 0;
}

function dropTargetsEqual(left: QueueDropTarget | null, right: QueueDropTarget | null): boolean {
  if (left === right) return true;
  if (!left || !right || left.kind !== right.kind) return false;
  if (left.kind === "list-end" && right.kind === "list-end") return true;
  return (
    left.kind === "row" &&
    right.kind === "row" &&
    left.index === right.index &&
    left.after === right.after
  );
}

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
  // Sheet drag is driven through refs + direct DOM transforms so pointer
  // moves never re-render the queue list.
  const sheetDragRef = useRef<{
    pointerId: number;
    startY: number;
    lastY: number;
    lastTime: number;
    velocity: number;
    distance: number;
    rafId: number;
  } | null>(null);
  const backdropRef = useRef<HTMLDivElement>(null);
  const sheetDragMovedRef = useRef(false);
  const [dragSource, setDragSource] = useState<QueueDragSource | null>(null);
  const [dropTarget, setDropTarget] = useState<QueueDropTarget | null>(null);
  const [touchDrag, setTouchDrag] = useState<TouchDragVisual | null>(null);
  const closingRef = useRef(false);
  const sheet = useRef<HTMLElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const emptyDropRef = useRef<HTMLDivElement>(null);
  const rowRefs = useRef(new Map<number, HTMLLIElement>());
  const handleRefs = useRef(new Map<number, HTMLButtonElement>());
  const pendingFocusIndex = useRef<number | null>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const touchSessionRef = useRef<TouchDragSession | null>(null);
  const suppressClickRef = useRef(false);
  const suppressClickTimerRef = useRef<ReturnType<typeof setTimeout>>();

  const latestRef = useRef({ queue, minReorderIndex, reorder, addFromHistory });
  latestRef.current = { queue, minReorderIndex, reorder, addFromHistory };

  const dismiss = (afterClose: () => void = close) => {
    if (closingRef.current) return;
    closingRef.current = true;
    touchSessionRef.current?.cleanup();
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      afterClose();
      return;
    }
    setClosing(true);
    timer.current = setTimeout(afterClose, 200);
  };

  /** Closes by continuing the drag motion off-screen instead of restarting
   *  the close keyframes from translateY(0). */
  const dismissFromDrag = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    touchSessionRef.current?.cleanup();
    const node = sheet.current;
    if (!node || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      close();
      return;
    }
    node.classList.remove("is-sheet-dragging");
    node.classList.add("is-sheet-dismissing");
    // Backdrop stays mounted for the slide-out; make it tap-transparent.
    backdropRef.current?.classList.add("is-closing");
    // Force a style flush so the transition runs from the drag position.
    void node.offsetHeight;
    node.style.transform = "translateY(105%)";
    if (backdropRef.current) backdropRef.current.style.opacity = "0";
    timer.current = setTimeout(close, 240);
  };

  const applySheetDragTransform = () => {
    const drag = sheetDragRef.current;
    const node = sheet.current;
    if (!drag || !node) return;
    drag.rafId = 0;
    node.style.transform = `translateY(${drag.distance}px)`;
    if (backdropRef.current) {
      const height = node.offsetHeight || 1;
      backdropRef.current.style.opacity = String(Math.max(0.25, 1 - drag.distance / height));
    }
  };

  const startSheetDrag = (event: ReactPointerEvent) => {
    if (!event.isPrimary || event.button !== 0 || closingRef.current) return;
    if ((event.target as HTMLElement).closest("button")) return;
    sheetDragMovedRef.current = false;
    sheetDragRef.current = {
      pointerId: event.pointerId,
      startY: event.clientY,
      lastY: event.clientY,
      lastTime: event.timeStamp,
      velocity: 0,
      distance: 0,
      rafId: 0,
    };
    sheet.current?.classList.add("is-sheet-dragging");
    event.currentTarget.setPointerCapture(event.pointerId);
  };
  const moveSheetDrag = (event: ReactPointerEvent) => {
    const drag = sheetDragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    const dt = Math.max(1, event.timeStamp - drag.lastTime);
    drag.velocity = (event.clientY - drag.lastY) / dt;
    drag.lastY = event.clientY;
    drag.lastTime = event.timeStamp;
    drag.distance = Math.max(0, event.clientY - drag.startY);
    if (Math.abs(event.clientY - drag.startY) > 10) sheetDragMovedRef.current = true;
    if (!drag.rafId) drag.rafId = window.requestAnimationFrame(applySheetDragTransform);
  };
  const endSheetDrag = (event: ReactPointerEvent, cancelled = false) => {
    const drag = sheetDragRef.current;
    if (!drag || event.pointerId !== drag.pointerId) return;
    sheetDragRef.current = null;
    if (drag.rafId) window.cancelAnimationFrame(drag.rafId);
    const distance = Math.max(0, event.clientY - drag.startY);
    const node = sheet.current;
    if (!cancelled && shouldDismissQueueSheet(distance, drag.velocity)) {
      if (node) node.style.transform = `translateY(${distance}px)`;
      dismissFromDrag();
      return;
    }
    if (node) {
      node.classList.remove("is-sheet-dragging");
      node.classList.add("is-sheet-snapping");
      void node.offsetHeight;
      node.style.transform = "translateY(0px)";
      window.setTimeout(() => {
        // Keep animation disabled after the snap: removing the class alone
        // would restart the sheet-in keyframes as a second animation.
        node.classList.remove("is-sheet-snapping");
        node.classList.add("is-sheet-settled");
        node.style.transform = "";
      }, 220);
    }
    if (backdropRef.current) backdropRef.current.style.opacity = "";
  };
  const sheetDragHandlers = {
    onPointerDown: startSheetDrag,
    onPointerMove: moveSheetDrag,
    onPointerUp: (event: ReactPointerEvent) => endSheetDrag(event),
    onPointerCancel: (event: ReactPointerEvent) => endSheetDrag(event, true),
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
    const unclaimTouch = claimSheetDragTouch(backdropRef.current, () => sheetDragMovedRef.current);
    return () => {
      unclaimTouch();
      clearTimeout(timer.current);
      clearTimeout(suppressClickTimerRef.current);
      touchSessionRef.current?.cleanup();
      document.removeEventListener("keydown", onKeyDown);
      unlock();
      previousFocus?.focus({ preventScroll: true });
    };
  }, []);

  const clearDragState = () => {
    setDragSource(null);
    setDropTarget(null);
    setTouchDrag(null);
  };

  const commitDrop = (source: QueueDragSource, target: QueueDropTarget | null) => {
    const {
      queue: liveQueue,
      minReorderIndex: liveMin,
      reorder: liveReorder,
      addFromHistory: liveAddFromHistory,
    } = latestRef.current;
    clearDragState();
    if (!target) return;
    if (target.kind === "list-end") {
      if (source.kind === "history") liveAddFromHistory?.(source.index);
      return;
    }
    if (source.kind === "up-next") {
      const destination = resolveQueueDropIndex(
        source.index,
        target.index,
        target.after,
        liveMin,
        liveQueue.songs.length - 1,
      );
      if (destination !== source.index) liveReorder(source.index, destination);
      return;
    }
    const destination = resolveQueueHistoryDropIndex(
      target.index,
      target.after,
      liveMin,
      liveQueue.songs.length,
    );
    liveAddFromHistory?.(source.index, destination);
  };

  const commitRowDrop = (targetIndex: number, after: boolean) => {
    if (!dragSource) return;
    commitDrop(dragSource, { kind: "row", index: targetIndex, after });
  };

  const commitListEndDrop = () => {
    if (!dragSource) {
      clearDragState();
      return;
    }
    commitDrop(dragSource, { kind: "list-end" });
  };

  const computeLiveDropTarget = (
    clientY: number,
    sourceKind: "up-next" | "history",
  ): QueueDropTarget | null => {
    const rows: QueueRowRect[] = [];
    for (const [index, node] of rowRefs.current.entries()) {
      const rect = node.getBoundingClientRect();
      rows.push({ index, top: rect.top, height: rect.height });
    }
    rows.sort((left, right) => left.index - right.index);
    const emptyRect = emptyDropRef.current?.getBoundingClientRect();
    const emptyZone = emptyRect ? { top: emptyRect.top, bottom: emptyRect.bottom } : null;
    return resolvePointerDropTarget(clientY, rows, sourceKind, emptyZone);
  };

  const startTouchDragCandidate = (
    event: ReactPointerEvent<HTMLElement>,
    source: QueueDragSource,
    song: Song,
    rowElement: HTMLLIElement | null,
    immediate: boolean,
  ) => {
    if (!event.isPrimary || event.pointerType === "mouse" || !rowElement) return;
    touchSessionRef.current?.cleanup();

    const rowRect = rowElement.getBoundingClientRect();
    const session: TouchDragSession = {
      pointerId: event.pointerId,
      source,
      song,
      startX: event.clientX,
      startY: event.clientY,
      latestY: event.clientY,
      offsetY: Math.max(0, Math.min(rowRect.height, event.clientY - rowRect.top)),
      left: rowRect.left,
      width: rowRect.width,
      active: false,
      dropTarget: null,
      cleanup: () => undefined,
    };

    const preventTouchScroll = (touchEvent: TouchEvent) => {
      if (session.active) touchEvent.preventDefault();
    };

    const updateTarget = (clientY: number) => {
      const next = computeLiveDropTarget(clientY, session.source.kind);
      if (!dropTargetsEqual(session.dropTarget, next)) {
        session.dropTarget = next;
        setDropTarget(next);
      }
    };

    const stepAutoScroll = () => {
      if (!session.active) return;
      const container = bodyRef.current;
      if (container) {
        const rect = container.getBoundingClientRect();
        const delta = computeDragAutoScrollDelta(session.latestY, rect.top, rect.bottom);
        if (delta !== 0) {
          const before = container.scrollTop;
          container.scrollTop += delta;
          if (container.scrollTop !== before) {
            updateTarget(session.latestY);
          }
        }
      }
      session.rafId = window.requestAnimationFrame(stepAutoScroll);
    };

    const activate = () => {
      if (session.active || touchSessionRef.current !== session) return;
      session.active = true;
      session.longPressTimer = undefined;
      suppressClickRef.current = true;
      clearTimeout(suppressClickTimerRef.current);
      try {
        navigator.vibrate?.(immediate ? 8 : 12);
      } catch {
        /* Haptic feedback is optional. */
      }
      setDragSource(session.source);
      setTouchDrag({
        source: session.source,
        song: session.song,
        clientY: session.latestY,
        offsetY: session.offsetY,
        left: session.left,
        width: session.width,
      });
      window.addEventListener("touchmove", preventTouchScroll, { passive: false });
      updateTarget(session.latestY);
      session.rafId = window.requestAnimationFrame(stepAutoScroll);
    };

    const finish = (commit: boolean) => {
      if (touchSessionRef.current !== session) return;
      const wasActive = session.active;
      const committedSource = session.source;
      const committedTarget = session.dropTarget;
      session.cleanup();
      if (!wasActive) return;
      suppressClickTimerRef.current = setTimeout(() => {
        suppressClickRef.current = false;
      }, 350);
      if (commit) commitDrop(committedSource, committedTarget);
      else clearDragState();
    };

    const onPointerMove = (moveEvent: PointerEvent) => {
      if (moveEvent.pointerId !== session.pointerId) return;
      session.latestY = moveEvent.clientY;
      if (!session.active) {
        const moved = Math.hypot(
          moveEvent.clientX - session.startX,
          moveEvent.clientY - session.startY,
        );
        if (moved > QUEUE_LONG_PRESS_SLOP) {
          session.cleanup();
        }
        return;
      }
      moveEvent.preventDefault();
      setTouchDrag((current) =>
        current ? { ...current, clientY: moveEvent.clientY } : current,
      );
      updateTarget(moveEvent.clientY);
    };

    const onPointerUp = (upEvent: PointerEvent) => {
      if (upEvent.pointerId !== session.pointerId) return;
      finish(true);
    };

    const onPointerCancel = (cancelEvent: PointerEvent) => {
      if (cancelEvent.pointerId !== session.pointerId) return;
      finish(false);
    };

    const onBlur = () => finish(false);

    session.cleanup = () => {
      clearTimeout(session.longPressTimer);
      session.longPressTimer = undefined;
      if (session.rafId !== undefined) {
        window.cancelAnimationFrame(session.rafId);
        session.rafId = undefined;
      }
      session.active = false;
      window.removeEventListener("pointermove", onPointerMove);
      window.removeEventListener("pointerup", onPointerUp);
      window.removeEventListener("pointercancel", onPointerCancel);
      window.removeEventListener("touchmove", preventTouchScroll);
      window.removeEventListener("blur", onBlur);
      if (touchSessionRef.current === session) {
        touchSessionRef.current = null;
      }
    };

    touchSessionRef.current = session;
    window.addEventListener("pointermove", onPointerMove, { passive: false });
    window.addEventListener("pointerup", onPointerUp);
    window.addEventListener("pointercancel", onPointerCancel);
    window.addEventListener("blur", onBlur);

    if (immediate) {
      activate();
    } else {
      session.longPressTimer = setTimeout(activate, QUEUE_LONG_PRESS_MS);
    }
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
      ref={backdropRef}
      className={`modal-backdrop queue-backdrop${closing ? " is-closing" : ""}`}
      onClick={() => dismiss()}
    >
      <section
        ref={sheet}
        tabIndex={-1}
        className={`queue-sheet${touchDrag ? " is-touch-dragging" : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="queue-title"
        onClick={(event) => event.stopPropagation()}
        onClickCapture={(event) => {
          if (!suppressClickRef.current) return;
          suppressClickRef.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
      >
        <div className="queue-sheet-handle" aria-hidden="true" {...sheetDragHandlers} />
        <header className="queue-header" {...sheetDragHandlers}>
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

        <div className="queue-body" ref={bodyRef}>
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
                    id={nowPlaying.song.id}
                    title={nowPlaying.song.title}
                    artist={nowPlaying.song.artist}
                    album={nowPlaying.song.album}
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
                ref={emptyDropRef}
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
                      key={queueEntryKey(queue, index)}
                      ref={(node) => {
                        if (node) rowRefs.current.set(index, node);
                        else rowRefs.current.delete(index);
                      }}
                      className={`queue-row${isDragging ? " is-dragging" : ""}${isDropBefore ? " is-drop-before" : ""}${isDropAfter ? " is-drop-after" : ""}`}
                      draggable={canDrag}
                      onPointerDown={(event) => {
                        if (!canDrag) return;
                        const target = event.target as HTMLElement | null;
                        if (target?.closest(".queue-remove-btn, .queue-drag-handle")) return;
                        startTouchDragCandidate(
                          event,
                          { kind: "up-next", index },
                          song,
                          event.currentTarget,
                          false,
                        );
                      }}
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
                          onPointerDown={(event) => {
                            startTouchDragCandidate(
                              event,
                              { kind: "up-next", index },
                              song,
                              rowRefs.current.get(index) ?? null,
                              true,
                            );
                          }}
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
                          id={song.id}
                          title={song.title}
                          artist={song.artist}
                          album={song.album}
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
                      onPointerDown={(event) => {
                        const target = event.target as HTMLElement | null;
                        if (target?.closest(".queue-add-btn, .queue-drag-handle")) return;
                        startTouchDragCandidate(
                          event,
                          { kind: "history", index },
                          song,
                          event.currentTarget,
                          false,
                        );
                      }}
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
                        onPointerDown={(event) => {
                          startTouchDragCandidate(
                            event,
                            { kind: "history", index },
                            song,
                            event.currentTarget.closest("li"),
                            true,
                          );
                        }}
                      >
                        ⠿
                      </span>
                      <button
                        type="button"
                        className="queue-history-item"
                        onClick={() => dismiss(() => restore(index))}
                      >
                        <SongCover
                          id={song.id}
                          title={song.title}
                          artist={song.artist}
                          album={song.album}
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

        {touchDrag && (
          <div
            className="queue-drag-ghost"
            aria-hidden="true"
            style={{
              left: `${touchDrag.left}px`,
              width: `${touchDrag.width}px`,
              transform: `translate3d(0, ${touchDrag.clientY - touchDrag.offsetY}px, 0)`,
            }}
          >
            <span className="queue-drag-handle">⠿</span>
            <SongCover
              id={touchDrag.song.id}
              title={touchDrag.song.title}
              artist={touchDrag.song.artist}
              album={touchDrag.song.album}
              url={touchDrag.song.album_cover_url}
            />
            <span className="queue-song-text">
              <strong>{touchDrag.song.title}</strong>
              <small>{touchDrag.song.artist}</small>
            </span>
          </div>
        )}
      </section>
    </div>
  );
}
