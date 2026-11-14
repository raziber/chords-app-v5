/** Accessible queue and playback-history sheet. */
import { useEffect, useRef, useState } from "react";
import { lockPageScroll } from "../../components/SongActionsMenu";
import type { SongQueue } from "../../lib/songs/songQueue";

export function QueueSheet({
  queue,
  move,
  restore,
  remove,
  reorder,
  clear,
  close,
}: {
  queue: SongQueue;
  move: (index: number) => void;
  restore: (index: number) => void;
  remove: (index: number) => void;
  reorder: (from: number, to: number) => void;
  clear: () => void;
  close: () => void;
}) {
  const visibleSongs =
    queue.currentIndex >= 0 ? queue.songs.slice(queue.currentIndex) : queue.songs;
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const sheet = useRef<HTMLElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout>>();
  const dismiss = (afterClose: () => void = close) => {
    if (closingRef.current) return;
    closingRef.current = true;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      afterClose();
      return;
    }
    setClosing(true);
    timer.current = setTimeout(afterClose, 220);
  };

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
        <div className="queue-heading">
          <div>
            <p>UP NEXT</p>
            <h2 id="queue-title">Queue</h2>
          </div>
          <button type="button" aria-label="Close queue" onClick={() => dismiss()}>
            ×
          </button>
        </div>
        {queue.history.length > 0 && (
          <>
            <div className="queue-section-title">
              <h3>Recently played</h3>
            </div>
            <div className="queue-history">
              {[...queue.history].reverse().map((item, offset) => {
                const index = queue.history.length - 1 - offset;
                return (
                  <button
                    type="button"
                    key={`${item.id}-${item.source_url}-${index}`}
                    onClick={() => dismiss(() => restore(index))}
                  >
                    <span>{item.title}</span>
                    <small>{item.artist}</small>
                  </button>
                );
              })}
            </div>
          </>
        )}
        <div className="queue-section-title">
          <h3>{queue.source || "Your queue"}</h3>
          {visibleSongs.length > 0 && (
            <button type="button" onClick={() => dismiss(clear)}>
              Clear
            </button>
          )}
        </div>
        {visibleSongs.length === 0 ? (
          <div className="empty">
            Your queue is empty. Use the three-dot menu on any song to add it here.
          </div>
        ) : (
          <ol className="queue-list">
            {visibleSongs.map((item, offset) => {
              const index = queue.currentIndex >= 0 ? queue.currentIndex + offset : offset;
              const current = index === queue.currentIndex;
              return (
                <li
                  key={`${item.id}-${item.source_url}-${index}`}
                  className={current ? "current" : ""}
                >
                  <button
                    type="button"
                    className="queue-song"
                    onClick={() => dismiss(() => move(index))}
                  >
                    <strong>{item.title}</strong>
                    <small>
                      {item.artist}
                      {current ? " · Now playing" : ""}
                    </small>
                  </button>
                  <span>
                    <button
                      type="button"
                      aria-label={`Move ${item.title} up`}
                      disabled={current || index === 0}
                      onClick={() => reorder(index, index - 1)}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${item.title} down`}
                      disabled={index === queue.songs.length - 1}
                      onClick={() => reorder(index, index + 1)}
                    >
                      ↓
                    </button>
                    <button
                      type="button"
                      aria-label={`Remove ${item.title}`}
                      onClick={() => remove(index)}
                    >
                      ×
                    </button>
                  </span>
                </li>
              );
            })}
          </ol>
        )}
      </section>
    </div>
  );
}
