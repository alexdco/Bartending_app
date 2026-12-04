/**
 * The debounced, serialized autosave queue behind My gear (spec 0075 AC-18)
 * and the taste profile editor (spec 0081 AC-4). The UI updates its own cache
 * optimistically and hands every change here. Changes are debounced into one
 * save of the latest state (or sent at once with `immediate`). Saves are
 * serialized (one in flight, last write wins), and a failure rolls back to
 * the last state the server confirmed, never an older one.
 *
 * Framework free: the app wires `onSaved` and `onFailed` to its query cache.
 * The only mutable state is this closure, an edge by design (timers and
 * network), so the rest of the feature code stays pure.
 */

export type SaveResult<T, E extends string> =
  | { readonly ok: true; readonly value: T }
  | { readonly ok: false; readonly error: E; readonly cause?: unknown };

export interface SaveQueueOptions<T, E extends string> {
  /** Saves the full state, so the last write wins. */
  readonly save: (state: T) => Promise<SaveResult<T, E>>;
  /**
   * A save landed and nothing newer is waiting: the server's state, plus the
   * state the UI showed before this run of changes began, so one settled
   * save reports at most one update.
   */
  readonly onSaved: (saved: T, previous: T) => void;
  /** A save failed and nothing newer is waiting: roll back to `confirmed`. */
  readonly onFailed: (confirmed: T, error: E) => void;
  /** The error a thrown save becomes. */
  readonly unknownError: E;
  readonly debounceMs: number;
}

export interface SaveQueue<T> {
  /**
   * Queues `next`. `current` is the state the UI showed before this change;
   * when the queue is idle it is the server confirmed state to roll back to.
   */
  readonly change: (current: T, next: T, options?: { readonly immediate?: boolean }) => void;
  /** Whether the last settled save failed (cleared by the next change). */
  readonly failed: () => boolean;
  /** For useSyncExternalStore style subscribers; returns the unsubscribe. */
  readonly subscribe: (listener: () => void) => () => void;
  readonly dispose: () => void;
}

export function createSaveQueue<T, E extends string>(
  options: SaveQueueOptions<T, E>,
): SaveQueue<T> {
  let confirmed: T | null = null;
  // The state before the current run of changes; reported with onSaved.
  let baseline: T | null = null;
  let desired: T | null = null;
  let timer: ReturnType<typeof setTimeout> | null = null;
  let inFlight = false;
  let lastFailed = false;
  let disposed = false;
  const listeners = new Set<() => void>();

  const setFailed = (value: boolean) => {
    if (lastFailed === value) return;
    lastFailed = value;
    listeners.forEach((listener) => listener());
  };

  const idle = () => !inFlight && desired === null && timer === null;

  const flush = (): void => {
    timer = null;
    if (inFlight || desired === null || disposed) return;
    const sending = desired;
    desired = null;
    inFlight = true;
    void options
      .save(sending)
      .catch((cause: unknown): SaveResult<T, E> => ({
        ok: false,
        error: options.unknownError,
        cause,
      }))
      .then((result) => {
        inFlight = false;
        if (disposed) return;
        if (result.ok) confirmed = result.value;
        if (timer !== null) return; // a debounced change will flush itself
        if (desired !== null) {
          flush(); // a change arrived while this save was in flight
          return;
        }
        if (result.ok) {
          setFailed(false);
          options.onSaved(result.value, baseline ?? result.value);
        } else {
          setFailed(true);
          if (confirmed !== null) options.onFailed(confirmed, result.error);
        }
      });
  };

  return {
    change: (current, next, changeOptions) => {
      if (disposed) return;
      if (idle()) {
        confirmed = current;
        baseline = current;
      }
      desired = next;
      setFailed(false);
      if (timer !== null) clearTimeout(timer);
      timer = null;
      if (changeOptions?.immediate) {
        flush();
      } else {
        timer = setTimeout(flush, options.debounceMs);
      }
    },
    failed: () => lastFailed,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    dispose: () => {
      disposed = true;
      if (timer !== null) clearTimeout(timer);
      timer = null;
      listeners.clear();
    },
  };
}
