/** Debounces account preference writes and reports only the latest save result. */

export const PREFERENCE_SAVE_DELAY_MS = 280;

type PreferenceSaverOptions<T> = {
  save: (value: T) => Promise<unknown>;
  onError: () => void;
  onSuccess?: () => void;
  delayMs?: number;
};

/**
 * Queues preference saves until changes settle.
 * A newer value replaces any waiting save. Failures from superseded requests are ignored.
 */
export function createPreferenceSaver<T>({ save, onError, onSuccess, delayMs = PREFERENCE_SAVE_DELAY_MS }: PreferenceSaverOptions<T>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let generation = 0;
  let pending: T | undefined;
  let inFlight = false;
  let disposed = false;

  const flush = async (value: T, id: number) => {
    inFlight = true;
    try {
      await save(value);
      if (!disposed && id === generation) onSuccess?.();
    } catch {
      if (!disposed && id === generation) onError();
    } finally {
      inFlight = false;
      if (pending !== undefined) {
        const next = pending;
        pending = undefined;
        void flush(next, generation);
      }
    }
  };

  const send = (value: T, id: number) => {
    if (inFlight) {
      pending = value;
      return;
    }
    void flush(value, id);
  };

  return {
    schedule(value: T) {
      generation += 1;
      pending = value;
      clearTimeout(timer);
      const id = generation;
      timer = setTimeout(() => {
        const next = pending;
        pending = undefined;
        if (next !== undefined) send(next, id);
      }, delayMs);
    },
    dispose() {
      clearTimeout(timer);
      const next = pending;
      pending = undefined;
      disposed = true;
      if (next !== undefined) send(next, generation);
    },
  };
}
