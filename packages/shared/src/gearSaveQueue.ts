import type { GearError, GearResult, UserGear, UserGearPatch } from "./gear";

/**
 * Spec 0075 AC-18: the gear save queue both apps use. The UI updates its own
 * cache optimistically and hands every change here. Checkbox ticks are
 * debounced into one upsert of the latest state; the `only_my_gear` toggle
 * goes out at once. Saves are serialized (one in flight, last write wins),
 * and a failure rolls back to the last state the server confirmed, never an
 * older one.
 *
 * Framework free: the app wires `onSaved` and `onFailed` to its query cache.
 * The only mutable state is this closure, an edge by design (timers and
 * network), so the rest of the gear code stays pure.
 */

export const GEAR_SAVE_DEBOUNCE_MS = 600;

export interface GearSaveQueueOptions {
  /** Upserts the full gear state (every field, so the last write wins). */
  readonly save: (patch: UserGearPatch) => Promise<GearResult<UserGear>>;
  /**
   * A save landed and nothing newer is waiting: the server's row, plus the
   * state the UI showed before this run of changes began (spec 0075 AC-16
   * compares the two, so one settled save reports at most one update).
   */
  readonly onSaved: (saved: UserGear, previous: UserGear) => void;
  /** A save failed and nothing newer is waiting: roll back to `confirmed`. */
  readonly onFailed: (confirmed: UserGear, error: GearError) => void;
  readonly debounceMs?: number;
}

export interface GearSaveQueue {
  /**
   * Queues `next`. `current` is the state the UI showed before this change;
   * when the queue is idle it is the server confirmed state to roll back to.
   */
  readonly change: (
    current: UserGear,
    next: UserGear,
    options?: { readonly immediate?: boolean },
  ) => void;
  /** Whether the last settled save failed (cleared by the next change). */
  readonly failed: () => boolean;
  /** For useSyncExternalStore style subscribers; returns the unsubscribe. */
  readonly subscribe: (listener: () => void) => () => void;
  readonly dispose: () => void;
}

/** The whole state as a patch, so a save never depends on an earlier one. */
export function fullGearPatch(gear: UserGear): UserGearPatch {
  return { tools: gear.tools, glassFamilies: gear.glassFamilies, onlyMyGear: gear.onlyMyGear };
}

export function createGearSaveQueue(options: GearSaveQueueOptions): GearSaveQueue {
  const debounceMs = options.debounceMs ?? GEAR_SAVE_DEBOUNCE_MS;
  let confirmed: UserGear | null = null;
  // The state before the current run of changes; reported with onSaved.
  let baseline: UserGear | null = null;
  let desired: UserGear | null = null;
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
      .save(fullGearPatch(sending))
      .catch((cause: unknown): GearResult<UserGear> => ({ ok: false, error: "unknown", cause }))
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
        timer = setTimeout(flush, debounceMs);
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
