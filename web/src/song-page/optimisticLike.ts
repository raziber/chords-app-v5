/**
 * Coordinates optimistic like/unlike toggles so the UI updates immediately
 * while serializing API mutations and reverting cleanly on failure.
 */

export type LikePersistence = {
  like: () => Promise<void>;
  unlike: () => Promise<void>;
  refresh: () => void | Promise<void>;
  onError: (message: string) => void;
};

export type OptimisticLikeController = {
  /** Current liked state to display in the UI. */
  getLiked: () => boolean;
  /** Synchronizes the controller with the latest library-derived liked state. */
  syncServerLiked: (liked: boolean) => void;
  /** Resets optimistic state when switching to a different song. */
  reset: (liked: boolean) => void;
  /** Flips the displayed liked state immediately and persists in the background. */
  toggle: (persistence: LikePersistence) => Promise<void>;
};

/**
 * Creates a single-song optimistic like controller that coalesces rapid clicks
 * while a mutation is in flight instead of issuing concurrent API requests.
 */
export function createOptimisticLikeController(
  initialServerLiked: boolean,
  onChange: (liked: boolean) => void,
): OptimisticLikeController {
  let serverLiked = initialServerLiked;
  let optimisticLiked: boolean | null = null;
  let confirmedLiked = initialServerLiked;
  let inFlight = false;
  let pendingTarget: boolean | null = null;
  let generation = 0;

  const currentLiked = () => optimisticLiked ?? serverLiked;

  const setOptimistic = (next: boolean | null) => {
    optimisticLiked = next;
    onChange(currentLiked());
  };

  return {
    getLiked: currentLiked,

    syncServerLiked(nextServerLiked: boolean) {
      const changed = nextServerLiked !== serverLiked;
      serverLiked = nextServerLiked;
      if (!inFlight) {
        if (changed) {
          confirmedLiked = nextServerLiked;
          optimisticLiked = null;
          onChange(nextServerLiked);
        } else if (optimisticLiked === nextServerLiked) {
          optimisticLiked = null;
        }
      }
    },

    reset(nextServerLiked: boolean) {
      generation += 1;
      serverLiked = nextServerLiked;
      confirmedLiked = nextServerLiked;
      inFlight = false;
      pendingTarget = null;
      setOptimistic(null);
    },

    async toggle(persistence: LikePersistence) {
      const next = !currentLiked();
      setOptimistic(next);

      if (inFlight) {
        pendingTarget = next;
        return;
      }

      const runGeneration = generation;
      inFlight = true;
      confirmedLiked = !next;
      let target: boolean | null = next;
      let mutated = false;

      while (target !== null) {
        const desired = target;
        target = null;
        if (desired === confirmedLiked) break;

        try {
          if (desired) await persistence.like();
          else await persistence.unlike();
          if (runGeneration !== generation) return;
          confirmedLiked = desired;
          mutated = true;
        } catch (error) {
          if (runGeneration !== generation) return;
          pendingTarget = null;
          inFlight = false;
          setOptimistic(confirmedLiked === serverLiked ? null : confirmedLiked);
          persistence.onError(
            error instanceof Error ? error.message : "Could not update liked songs.",
          );
          if (mutated) {
            try {
              await Promise.resolve(persistence.refresh());
            } catch {
              /* Refresh reports its own failures. */
            }
          }
          return;
        }

        if (pendingTarget !== null) {
          target = pendingTarget;
          pendingTarget = null;
        }
      }

      if (runGeneration !== generation) return;
      inFlight = false;
      if (confirmedLiked === serverLiked) optimisticLiked = null;
      if (mutated) {
        try {
          await Promise.resolve(persistence.refresh());
        } catch {
          /* Refresh reports its own failures. */
        }
      }
    },
  };
}
