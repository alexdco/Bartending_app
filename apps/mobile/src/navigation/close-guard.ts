// Spec 0104: what closing a capture modal does, the same for every close path
// (swipe down, Android back, the close X, a Cancel button). A running request
// wins over unsaved work, so a save in flight never offers to be discarded.

export type CloseDecision = "block" | "confirm" | "allow";

export interface CloseGuardState {
  /** A scan, add, or save request is running (AC-7). */
  readonly busy: boolean;
  /** There is work closing would throw away (AC-5, AC-6). */
  readonly dirty: boolean;
}

export const closeDecision = ({ busy, dirty }: CloseGuardState): CloseDecision =>
  busy ? "block" : dirty ? "confirm" : "allow";
