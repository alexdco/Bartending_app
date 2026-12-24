// @vitest-environment jsdom
import { act, createElement, type ReactNode } from "react";
// @ts-expect-error mobile ships react-dom 19.2.3 (matching its react) without @types/react-dom.
import * as reactDomClient from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { GuidedTimer } from "@bartendingapp/shared";

// Spec 0103 AC-10 on mobile: the countdown comes from a stored end time, a run
// out in front of you vibrates once, and a run out in the background shows
// Done on return with no vibration. React Native is the mocked boundary:
// `AppState` (current state plus change listeners) and `Vibration`. Fake
// timers stand in for the clock; a background is modeled the way Android runs
// it, with JavaScript timers paused while the wall clock moves on.

type AppStateName = "active" | "background" | "inactive";

const rn = vi.hoisted(() => ({
  currentState: "active" as AppStateName,
  listeners: new Set<(next: AppStateName) => void>(),
  vibrate: vi.fn(),
}));

vi.mock("react-native", () => ({
  AppState: {
    get currentState() {
      return rn.currentState;
    },
    addEventListener: (_type: "change", listener: (next: AppStateName) => void) => {
      rn.listeners.add(listener);
      return { remove: () => rn.listeners.delete(listener) };
    },
  },
  Vibration: { vibrate: rn.vibrate },
}));

const { useGuidedTimer } = await import("./use-guided-timer");

type Controls = ReturnType<typeof useGuidedTimer>;
interface TestRoot {
  render(node: ReactNode): void;
  unmount(): void;
}
const { createRoot } = reactDomClient as { createRoot: (container: Element) => TestRoot };

const SHAKE_12: GuidedTimer = { method: "shake", seconds: 12 };
const TICK_MS = 250;

let root: TestRoot | null = null;

function renderTimer(timer: GuidedTimer | null): { readonly current: () => Controls } {
  let latest: Controls | null = null;
  function Probe() {
    latest = useGuidedTimer(timer);
    return null;
  }
  root = createRoot(document.createElement("div"));
  act(() => root?.render(createElement(Probe)));
  return {
    current: () => {
      if (latest === null) throw new Error("the hook has not rendered");
      return latest;
    },
  };
}

/**
 * Moves the clock and lets the 250 ms interval run, as when the app is in
 * front. One tick per `act`, so React renders between ticks the way it does on
 * a device (one long `act` would batch the renders and replay stale ticks).
 */
function runFor(ms: number) {
  for (let elapsed = 0; elapsed < ms; elapsed += TICK_MS) {
    act(() => {
      vi.advanceTimersByTime(Math.min(TICK_MS, ms - elapsed));
    });
  }
}

/** Android in the background: timers stop, the wall clock does not. */
function backgroundFor(ms: number) {
  rn.currentState = "background";
  act(() => rn.listeners.forEach((listener) => listener("background")));
  vi.setSystemTime(Date.now() + ms);
}

/** Back in front: AppState already reads active when the overdue tick fires. */
function returnTickFirst() {
  rn.currentState = "active";
  runFor(TICK_MS);
  act(() => rn.listeners.forEach((listener) => listener("active")));
}

function returnListenerFirst() {
  rn.currentState = "active";
  act(() => rn.listeners.forEach((listener) => listener("active")));
  runFor(TICK_MS);
}

beforeEach(() => {
  (globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-21T20:30:00Z"));
  rn.currentState = "active";
  rn.listeners.clear();
  rn.vibrate.mockReset();
});

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  vi.useRealTimers();
});

describe("useGuidedTimer (mobile)", () => {
  it("starts idle with the full length left", () => {
    const timer = renderTimer(SHAKE_12);

    expect(timer.current().state).toEqual({ status: "idle" });
    expect(timer.current().secondsLeft).toBe(12);
    expect(timer.current().doneAlert).toBe(false);
  });

  it("counts down from the stored end time while running (AC-10)", () => {
    const timer = renderTimer(SHAKE_12);

    act(() => timer.current().toggle());
    runFor(4_000);

    expect(timer.current().state.status).toBe("running");
    expect(timer.current().secondsLeft).toBe(8);
  });

  it("shows Done and vibrates once when it runs out in front of you (AC-10)", () => {
    const timer = renderTimer(SHAKE_12);

    act(() => timer.current().toggle());
    runFor(12_000 + TICK_MS);
    runFor(5_000);

    expect(timer.current().state).toEqual({ status: "done" });
    expect(timer.current().doneAlert).toBe(true);
    expect(rn.vibrate).toHaveBeenCalledTimes(1);
    expect(rn.vibrate).toHaveBeenCalledWith(300);
  });

  it("shows Done with no vibration when it ran out in the background and the overdue tick fires first on return (AC-10)", () => {
    // The emulator case: the 12 s timer ran out about 8 s before you came back.
    const timer = renderTimer(SHAKE_12);
    act(() => timer.current().toggle());
    runFor(2_000);

    backgroundFor(20_000);
    returnTickFirst();

    expect(timer.current().state).toEqual({ status: "done" });
    expect(timer.current().doneAlert).toBe(true);
    expect(rn.vibrate).not.toHaveBeenCalled();
  });

  it("shows Done with no vibration when the AppState listener runs first on return (AC-10)", () => {
    const timer = renderTimer(SHAKE_12);
    act(() => timer.current().toggle());

    backgroundFor(20_000);
    returnListenerFirst();

    expect(timer.current().state).toEqual({ status: "done" });
    expect(rn.vibrate).not.toHaveBeenCalled();
  });

  it("keeps the right time after a background that ends before zero, then vibrates in front (AC-10)", () => {
    const timer = renderTimer(SHAKE_12);
    act(() => timer.current().toggle());

    backgroundFor(5_000);
    returnTickFirst();

    expect(timer.current().state.status).toBe("running");
    expect(timer.current().secondsLeft).toBe(7);
    expect(rn.vibrate).not.toHaveBeenCalled();

    runFor(7_000);

    expect(timer.current().state).toEqual({ status: "done" });
    expect(rn.vibrate).toHaveBeenCalledTimes(1);
  });

  it("holds its time while paused and never runs out (AC-10)", () => {
    const timer = renderTimer(SHAKE_12);
    act(() => timer.current().toggle());
    runFor(3_000);

    act(() => timer.current().toggle());
    runFor(30_000);

    expect(timer.current().state.status).toBe("paused");
    expect(timer.current().secondsLeft).toBe(9);
    expect(rn.vibrate).not.toHaveBeenCalled();
  });

  it("resumes from where it paused (AC-10)", () => {
    const timer = renderTimer(SHAKE_12);
    act(() => timer.current().toggle());
    runFor(3_000);
    act(() => timer.current().toggle());
    runFor(10_000);

    act(() => timer.current().toggle());
    runFor(4_000);

    expect(timer.current().state.status).toBe("running");
    expect(timer.current().secondsLeft).toBe(5);
  });

  it("resets to idle and clears the Done alert (AC-10)", () => {
    const timer = renderTimer(SHAKE_12);
    act(() => timer.current().toggle());
    runFor(12_000 + TICK_MS);

    act(() => timer.current().reset());

    expect(timer.current().state).toEqual({ status: "idle" });
    expect(timer.current().doneAlert).toBe(false);
    expect(timer.current().secondsLeft).toBe(12);
  });

  it("dismisses the Done alert but stays done", () => {
    const timer = renderTimer(SHAKE_12);
    act(() => timer.current().toggle());
    runFor(12_000 + TICK_MS);

    act(() => timer.current().dismissDoneAlert());

    expect(timer.current().doneAlert).toBe(false);
    expect(timer.current().state).toEqual({ status: "done" });
  });

  it("does nothing on a step with no timer", () => {
    const timer = renderTimer(null);

    act(() => timer.current().toggle());
    runFor(60_000);

    expect(timer.current().state).toEqual({ status: "idle" });
    expect(rn.vibrate).not.toHaveBeenCalled();
  });

  it("stops listening for app state changes once unmounted", () => {
    const timer = renderTimer(SHAKE_12);
    act(() => timer.current().toggle());
    expect(rn.listeners.size).toBe(1);

    act(() => root?.unmount());
    root = null;

    expect(rn.listeners.size).toBe(0);
  });
});
