import type { GearError, GearResult, UserGear, UserGearPatch } from "./gear";
import { createSaveQueue, type SaveQueue } from "./saveQueue";

/**
 * Spec 0075 AC-18: the gear save queue both apps use. Checkbox ticks are
 * debounced into one upsert of the latest state; the `only_my_gear` toggle
 * goes out at once (`immediate`). The queue itself is the shared
 * `createSaveQueue` (serialized, last write wins, rolls back to the last
 * confirmed state on failure).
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

export type GearSaveQueue = SaveQueue<UserGear>;

/** The whole state as a patch, so a save never depends on an earlier one. */
export function fullGearPatch(gear: UserGear): UserGearPatch {
  return { tools: gear.tools, glassFamilies: gear.glassFamilies, onlyMyGear: gear.onlyMyGear };
}

export function createGearSaveQueue(options: GearSaveQueueOptions): GearSaveQueue {
  return createSaveQueue<UserGear, GearError>({
    save: (gear) => options.save(fullGearPatch(gear)),
    onSaved: options.onSaved,
    onFailed: options.onFailed,
    unknownError: "unknown",
    debounceMs: options.debounceMs ?? GEAR_SAVE_DEBOUNCE_MS,
  });
}
