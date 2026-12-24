/** A swipe that starts this close to the left edge is the stack's back gesture (AC-7). */
const EDGE_ZONE = 24;
/** How far a horizontal move must go before it counts as a swipe. */
const SWIPE_CLAIM = 16;
/** How far a released swipe must have gone to change the step. */
const SWIPE_DISTANCE = 56;

/** The PanResponder gesture numbers the swipe reads, in dp. */
export interface GuidedSwipeGesture {
  readonly x0: number;
  readonly moveX: number;
  readonly dx: number;
  readonly dy: number;
}

/**
 * AC-7: whether a move becomes a step swipe. PanResponder keeps `x0` at 0
 * until the responder is granted, so where the touch started is `moveX - dx`
 * (dx adds up from the start of the touch).
 */
export function guidedSwipeClaims({ moveX, dx, dy }: GuidedSwipeGesture): boolean {
  const startX = moveX - dx;
  return startX > EDGE_ZONE && Math.abs(dx) > SWIPE_CLAIM && Math.abs(dx) > Math.abs(dy) * 2;
}

/** AC-7: 1 for the next step (a left swipe), -1 for the previous one, 0 for too short. */
export function guidedSwipeMove(dx: number): 1 | -1 | 0 {
  if (dx <= -SWIPE_DISTANCE) return 1;
  if (dx >= SWIPE_DISTANCE) return -1;
  return 0;
}
