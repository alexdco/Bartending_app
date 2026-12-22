import { useCallback, useEffect, useState } from "react";
import { AppState, Vibration } from "react-native";
import {
  GUIDED_TIMER_IDLE,
  guidedTimerSecondsLeft,
  guidedTimerShouldVibrate,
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
  /** Start, pause, or resume (the big button). */
  readonly toggle: () => void;
  readonly reset: () => void;
  /** The full screen color change after the timer ran out, until the next move or reset. */
  readonly doneAlert: boolean;
  readonly dismissDoneAlert: () => void;
}

function isActive(): boolean {
  return AppState.currentState === "active";
}

/**
 * The shake or stir timer (spec 0103 AC-10), matching web's
 * use-guided-timer.ts. The countdown is computed from a stored end time, so
 * it stays right when the screen locks or the app goes to the background.
 * At zero a short `Vibration` fires; if it ran out in the background,
 * coming back shows Done at once with no vibration. It lives above the
 * steps, so it keeps running while you move between them.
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
    const settle = (active: boolean) => {
      const at = Date.now();
      setNow(at);
      const next = guidedTimerTick(state, at);
      if (next === state) {
        return;
      }
      setState(next);
      setDoneAlert(true);
      // Only when it runs out in front of you. On coming back from the
      // background the overdue tick can run before the AppState listener with
      // the app already active, so lateness, not just being active, decides.
      if (guidedTimerShouldVibrate(state, at, active)) {
        Vibration.vibrate(DONE_VIBRATION_MS);
      }
    };
    const interval = setInterval(() => settle(isActive()), TICK_MS);
    const subscription = AppState.addEventListener("change", (next) => {
      if (next === "active") settle(false);
    });
    return () => {
      clearInterval(interval);
      subscription.remove();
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
