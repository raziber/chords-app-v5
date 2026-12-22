/**
 * Touch-only swipe-right gesture wrapper for song list rows that reveals an
 * add-to-queue action behind the card and queues the song past a drag threshold.
 *
 * Keeps horizontal intent detection strict so normal taps and vertical scrolling
 * remain unaffected, and avoids setting transforms or overflow clipping at rest
 * so nested action menus and bottom sheets keep their layout behavior.
 */
import { useEffect, useRef, useState, type CSSProperties, type HTMLAttributes, type ReactNode } from 'react';
import { QueueFilledIcon } from './icons';

export const SWIPE_LOCK_DISTANCE = 10;
export const SWIPE_HORIZONTAL_RATIO = 1.25;
export const SWIPE_THRESHOLD = 120;
export const SWIPE_MAX_OFFSET = 164;

export type SwipeIntent = 'undecided' | 'horizontal' | 'scroll';

/** Locks gesture intent once finger travel exceeds the deadzone. */
export function resolveSwipeIntent(dx: number, dy: number): SwipeIntent {
  if (Math.abs(dx) < SWIPE_LOCK_DISTANCE && Math.abs(dy) < SWIPE_LOCK_DISTANCE) {
    return 'undecided';
  }
  if (dx > 0 && Math.abs(dx) > Math.abs(dy) * SWIPE_HORIZONTAL_RATIO) {
    return 'horizontal';
  }
  return 'scroll';
}

/** Converts horizontal touch travel into a damped right-only card offset in pixels. */
export function dampedSwipeOffset(dx: number): number {
  if (dx <= 0) return 0;
  if (dx <= SWIPE_THRESHOLD) return dx;
  return Math.min(SWIPE_MAX_OFFSET, SWIPE_THRESHOLD + (dx - SWIPE_THRESHOLD) * 0.35);
}

/** Returns true when releasing a swipe gesture should add the song to the queue. */
export function shouldCommitSwipeQueue(intent: SwipeIntent, offset: number): boolean {
  return intent === 'horizontal' && offset >= SWIPE_THRESHOLD;
}

type SwipeableSongRowProps = {
  className: string;
  onSwipeQueue?: () => void;
  disabled?: boolean;
  children?: ReactNode;
} & Omit<HTMLAttributes<HTMLDivElement>, 'className' | 'children'>;

export function SwipeableSongRow({
  className,
  onSwipeQueue,
  disabled = false,
  children,
  ...rest
}: SwipeableSongRowProps) {
  const enabled = Boolean(onSwipeQueue) && !disabled;
  const contentRef = useRef<HTMLDivElement>(null);
  const onQueueRef = useRef(onSwipeQueue);
  onQueueRef.current = onSwipeQueue;

  const [offset, setOffset] = useState(0);
  const [dragging, setDragging] = useState(false);
  const [active, setActive] = useState(false);
  const [committed, setCommitted] = useState(false);

  const suppressClickRef = useRef(false);
  const suppressTimerRef = useRef<ReturnType<typeof setTimeout>>();
  const settleTimerRef = useRef<ReturnType<typeof setTimeout>>();

  useEffect(() => {
    if (!enabled) {
      setOffset(0);
      setDragging(false);
      setActive(false);
      setCommitted(false);
      return;
    }
    const element = contentRef.current;
    if (!element) return;

    let startX = 0;
    let startY = 0;
    let tracking = false;
    let intent: SwipeIntent = 'undecided';
    let currentOffset = 0;
    let vibrated = false;

    const resetTimers = () => {
      clearTimeout(settleTimerRef.current);
      settleTimerRef.current = undefined;
    };

    const armSuppressClick = () => {
      suppressClickRef.current = true;
      clearTimeout(suppressTimerRef.current);
      suppressTimerRef.current = setTimeout(() => {
        suppressClickRef.current = false;
      }, 350);
    };

    const finishGesture = (allowCommit: boolean) => {
      if (!tracking) return;
      tracking = false;
      const wasHorizontal = intent === 'horizontal';
      const didCommit = allowCommit && shouldCommitSwipeQueue(intent, currentOffset);
      intent = 'undecided';
      currentOffset = 0;
      vibrated = false;

      if (!wasHorizontal) return;
      armSuppressClick();
      setDragging(false);
      setOffset(0);

      if (didCommit) {
        setCommitted(true);
        onQueueRef.current?.();
      }

      const reduced =
        typeof window !== 'undefined' &&
        window.matchMedia('(prefers-reduced-motion: reduce)').matches;
      resetTimers();
      if (reduced) {
        setActive(false);
        setCommitted(false);
      } else {
        settleTimerRef.current = setTimeout(() => {
          setActive(false);
          setCommitted(false);
        }, didCommit ? 260 : 220);
      }
    };

    const onTouchStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) {
        finishGesture(false);
        return;
      }
      const target = event.target as HTMLElement | null;
      if (target?.closest('.song-actions-panel, .song-actions-backdrop')) return;
      resetTimers();
      setCommitted(false);
      const touch = event.touches[0];
      startX = touch.clientX;
      startY = touch.clientY;
      tracking = true;
      intent = 'undecided';
      currentOffset = 0;
      vibrated = false;
    };

    const onTouchMove = (event: TouchEvent) => {
      if (!tracking) return;
      if (event.touches.length !== 1) {
        finishGesture(false);
        return;
      }
      const touch = event.touches[0];
      const dx = touch.clientX - startX;
      const dy = touch.clientY - startY;

      if (intent === 'undecided') {
        intent = resolveSwipeIntent(dx, dy);
        if (intent === 'scroll') {
          tracking = false;
          return;
        }
        if (intent === 'undecided') return;
        setActive(true);
        setDragging(true);
      }

      if (intent === 'horizontal') {
        event.preventDefault();
        const nextOffset = dampedSwipeOffset(dx);
        currentOffset = nextOffset;
        setOffset(nextOffset);
        if (!vibrated && nextOffset >= SWIPE_THRESHOLD) {
          vibrated = true;
          try {
            navigator.vibrate?.(10);
          } catch {
            /* Haptic feedback is optional. */
          }
        }
      }
    };

    const onTouchEnd = () => finishGesture(true);
    const onTouchCancel = () => finishGesture(false);

    element.addEventListener('touchstart', onTouchStart, { passive: true });
    element.addEventListener('touchmove', onTouchMove, { passive: false });
    element.addEventListener('touchend', onTouchEnd, { passive: true });
    element.addEventListener('touchcancel', onTouchCancel, { passive: true });

    return () => {
      resetTimers();
      clearTimeout(suppressTimerRef.current);
      element.removeEventListener('touchstart', onTouchStart);
      element.removeEventListener('touchmove', onTouchMove);
      element.removeEventListener('touchend', onTouchEnd);
      element.removeEventListener('touchcancel', onTouchCancel);
    };
  }, [enabled]);

  if (!enabled) {
    return (
      <div className={className} {...rest}>
        {children}
      </div>
    );
  }

  const progress = Math.min(1, offset / SWIPE_THRESHOLD);
  const armed = offset >= SWIPE_THRESHOLD;

  return (
    <div
      className={`song-swipe-row is-swipeable${active ? ' is-swiping' : ''}${dragging ? ' is-dragging' : ''}${armed ? ' is-armed' : ''}${committed ? ' is-committed' : ''}`}
      style={active ? ({ '--swipe-offset': `${offset}px` } as CSSProperties) : undefined}
    >
      <div className="song-swipe-action" aria-hidden="true">
        <span
          className="song-swipe-action-inner"
          style={
            active
              ? {
                  opacity: Math.max(0.25, progress),
                  transform: `scale(${armed || committed ? 1.08 : 0.85 + progress * 0.15})`,
                }
              : undefined
          }
        >
          <QueueFilledIcon />
          <span>{committed ? 'Queued' : 'Queue'}</span>
        </span>
      </div>
      <div
        ref={contentRef}
        className={`${className} song-swipe-content${dragging ? ' is-dragging' : ''}${active ? ' is-active' : ''}`}
        style={active ? { transform: `translateX(${offset}px)` } : undefined}
        onClickCapture={(event) => {
          if (!suppressClickRef.current) return;
          suppressClickRef.current = false;
          event.preventDefault();
          event.stopPropagation();
        }}
        {...rest}
      >
        {children}
      </div>
    </div>
  );
}
