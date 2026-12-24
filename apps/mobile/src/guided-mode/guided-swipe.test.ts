import { describe, expect, it } from "vitest";
import { guidedSwipeClaims, guidedSwipeMove } from "./guided-swipe";

// Spec 0103 AC-7 on mobile: a horizontal swipe moves between steps, except one
// that starts at the left edge (the stack's back gesture). The numbers are
// React Native PanResponder gesture state in dp. Before the responder is
// granted, PanResponder keeps `x0` at 0, so the start point must come from
// `moveX - dx` (dx adds up from the start of the touch).

describe("guidedSwipeClaims", () => {
  it("claims a horizontal swipe that starts in the middle of the screen (AC-7)", () => {
    // The emulator swipe: started near x 324, now 55 dp to the left; x0 still 0.
    expect(guidedSwipeClaims({ x0: 0, moveX: 269, dx: -55, dy: 0 })).toBe(true);
  });

  it("claims a swipe to the right as well (AC-7)", () => {
    expect(guidedSwipeClaims({ x0: 0, moveX: 220, dx: 40, dy: 3 })).toBe(true);
  });

  it("leaves a swipe that starts within 24 dp of the left edge to the stack (AC-7)", () => {
    expect(guidedSwipeClaims({ x0: 0, moveX: 80, dx: 60, dy: 0 })).toBe(false);
    expect(guidedSwipeClaims({ x0: 0, moveX: 84, dx: 60, dy: 0 })).toBe(false);
    expect(guidedSwipeClaims({ x0: 0, moveX: 85, dx: 60, dy: 0 })).toBe(true);
  });

  it("waits until the move passes 16 dp", () => {
    expect(guidedSwipeClaims({ x0: 0, moveX: 284, dx: -16, dy: 0 })).toBe(false);
    expect(guidedSwipeClaims({ x0: 0, moveX: 283, dx: -17, dy: 0 })).toBe(true);
  });

  it("leaves a mostly vertical move to the scroll view", () => {
    expect(guidedSwipeClaims({ x0: 0, moveX: 270, dx: -30, dy: 15 })).toBe(false);
    expect(guidedSwipeClaims({ x0: 0, moveX: 270, dx: -30, dy: 40 })).toBe(false);
    expect(guidedSwipeClaims({ x0: 0, moveX: 270, dx: -30, dy: 14 })).toBe(true);
  });
});

describe("guidedSwipeMove", () => {
  it("goes to the next step on a left swipe of at least 56 dp (AC-7)", () => {
    expect(guidedSwipeMove(-56)).toBe(1);
    expect(guidedSwipeMove(-200)).toBe(1);
  });

  it("goes back on a right swipe of at least 56 dp (AC-7)", () => {
    expect(guidedSwipeMove(56)).toBe(-1);
  });

  it("does nothing on a short swipe", () => {
    expect(guidedSwipeMove(-55)).toBe(0);
    expect(guidedSwipeMove(55)).toBe(0);
    expect(guidedSwipeMove(0)).toBe(0);
  });
});
