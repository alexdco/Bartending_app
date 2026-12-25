"use client";

import { useCallback, useEffect, useState } from "react";
import {
  GUIDED_TIMER_IDLE,
  guidedTimerSecondsLeft,
  guidedTimerTick,
  guidedTimerToggle,
  type GuidedTimer,
  type GuidedTimerState,
} from "@bartendingapp/shared";

/** How often the countdown redraws; the time itself always comes from the stored end time. */
const TICK_MS = 250;
const DONE_VIBRATION_MS = 300;

export interface GuidedTimerControls {
  readonly state: GuidedTimerState;
  readonly secondsLeft: number;
  /** Start, pause, or resume (the big button, the T key). */
  readonly toggle: () => void;
  readonly reset: () => void;
  /** The full screen color change after the timer ran out, until the next move or reset. */
  readonly doneAlert: boolean;
  readonly dismissDoneAlert: () => void;
}

function isVisible(): boolean {
  return document.visibilityState === "visible";
}

/**
 * The shake or stir timer (spec 0103 AC-10). The countdown is computed from
 * a stored end time, so it stays right when the screen locks or the tab is
 * hidden. At zero a short vibration fires where the browser has
 * `navigator.vibrate` (not iOS Safari); if it ran out while the tab was
 * hidden, coming back shows Done at once with no vibration. It lives above
 * the steps, so it keeps running while you move between them.
 */
export function useGuidedTimer(timer: GuidedTimer | null): GuidedTimerControls {
  const totalMs = (timer?.seconds ?? 0) * 1000;
  const [state, setState] = useState<GuidedTimerState>(GUIDED_TIMER_IDLE);
  const [now, setNow] = useState(() => Date.now());
  const [doneAlert, setDoneAlert] = useState(false);

  useEffect(() => {
    if (state.status !== "running") {
      return;
    }
    const check = () => {
      const at = Date.now();
      setNow(at);
      const next = guidedTimerTick(state, at);
      if (next === state) {
        return;
      }
      setState(next);
      setDoneAlert(true);
      // Only when it ran out in front of you, never on coming back to a hidden tab.
      if (isVisible() && "vibrate" in navigator) {
        navigator.vibrate(DONE_VIBRATION_MS);
      }
    };
    const interval = window.setInterval(check, TICK_MS);
    // A hidden tab may not tick at all; coming back settles the state before any vibration.
    const handleVisibilityChange = () => {
      if (!isVisible()) {
        return;
      }
      const at = Date.now();
      setNow(at);
      const next = guidedTimerTick(state, at);
      if (next !== state) {
        setState(next);
        setDoneAlert(true);
      }
    };
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibilityChange);
    };
  }, [state]);

  const toggle = useCallback(() => {
    if (totalMs === 0) {
      return;
    }
    const at = Date.now();
    setNow(at);
    setState((current) => guidedTimerToggle(current, totalMs, at));
  }, [totalMs]);

  const reset = useCallback(() => {
    setState(GUIDED_TIMER_IDLE);
    setDoneAlert(false);
  }, []);

  const dismissDoneAlert = useCallback(() => setDoneAlert(false), []);

  return {
    state,
    secondsLeft: guidedTimerSecondsLeft(state, totalMs, now),
    toggle,
    reset,
    doneAlert,
    dismissDoneAlert,
  };
}
