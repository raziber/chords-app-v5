import { useEffect } from 'react';

export function useScreenWakeLock(enabled: boolean): void {
  useEffect(() => {
    if (!enabled || !('wakeLock' in navigator)) return;

    let active = true;
    let lock: WakeLockSentinel | undefined;

    const acquire = async () => {
      if (!active || document.visibilityState !== 'visible' || lock) return;
      try {
        const requested = await navigator.wakeLock.request('screen');
        if (!active) {
          await requested.release();
          return;
        }
        lock = requested;
        requested.addEventListener('release', () => {
          if (lock === requested) lock = undefined;
        });
      } catch {
        // Wake locks are best-effort and may be denied by the browser or battery settings.
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === 'visible') void acquire();
    };

    document.addEventListener('visibilitychange', handleVisibilityChange);
    void acquire();

    return () => {
      active = false;
      document.removeEventListener('visibilitychange', handleVisibilityChange);
      void lock?.release();
      lock = undefined;
    };
  }, [enabled]);
}
