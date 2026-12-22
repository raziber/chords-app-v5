/**
 * Transient status notice controller and React hook.
 *
 * Keeps auto-dismiss timers and reset semantics pure so behavior is
 * deterministic and testable without a DOM, while always cleaning up pending
 * timers on replacement, manual dismissal, key changes, or unmount.
 */
import { useCallback, useEffect, useRef, useState } from 'react';

export const NOTICE_AUTO_DISMISS_MS = 4000;

export type NoticeController = {
  /** Returns the currently active notice message, if any. */
  get: () => string | undefined;
  /** Shows a notice (or clears it when blank) and restarts the auto-dismiss timer. */
  show: (message?: string) => void;
  /** Clears any active notice and cancels its pending auto-dismiss timer. */
  clear: () => void;
  /** Cancels any pending timer without notifying listeners (safe on unmount). */
  dispose: () => void;
};

/** Creates a framework-independent transient notice controller with auto-dismiss. */
export function createNoticeController(
  onChange: (message: string | undefined) => void,
  timeoutMs = NOTICE_AUTO_DISMISS_MS,
): NoticeController {
  let current: string | undefined;
  let timer: ReturnType<typeof setTimeout> | undefined;

  const cancelTimer = () => {
    if (timer !== undefined) {
      clearTimeout(timer);
      timer = undefined;
    }
  };

  return {
    get: () => current,

    show(message?: string) {
      cancelTimer();
      const next = message?.trim() ? message : undefined;
      current = next;
      onChange(next);
      if (next !== undefined && timeoutMs > 0) {
        timer = setTimeout(() => {
          timer = undefined;
          current = undefined;
          onChange(undefined);
        }, timeoutMs);
      }
    },

    clear() {
      cancelTimer();
      if (current === undefined) return;
      current = undefined;
      onChange(undefined);
    },

    dispose() {
      cancelTimer();
    },
  };
}

/**
 * Manages a transient status notice that auto-dismisses after `timeoutMs`
 * and clears automatically whenever `resetKey` changes or the component unmounts.
 */
export function useTransientNotice(
  resetKey?: string | number,
  timeoutMs = NOTICE_AUTO_DISMISS_MS,
): readonly [string | undefined, (message?: string) => void, () => void] {
  const [message, setMessage] = useState<string | undefined>(undefined);
  const mountedRef = useRef(true);
  const resetKeyRef = useRef(resetKey);
  const controllerRef = useRef<NoticeController | null>(null);
  if (!controllerRef.current) {
    controllerRef.current = createNoticeController((next) => {
      if (mountedRef.current) setMessage(next);
    }, timeoutMs);
  }

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      controllerRef.current?.dispose();
    };
  }, []);

  useEffect(() => {
    if (resetKeyRef.current !== resetKey) {
      resetKeyRef.current = resetKey;
      controllerRef.current?.clear();
    }
  }, [resetKey]);

  const show = useCallback((next?: string) => {
    controllerRef.current?.show(next);
  }, []);

  const clear = useCallback(() => {
    controllerRef.current?.clear();
  }, []);

  return [message, show, clear] as const;
}
