"use client";

import { useRef } from "react";
import { useTranslations } from "next-intl";
import type { GuidedTimer } from "@bartendingapp/shared";
import { Button } from "@/components/button";
import type { GuidedTimerControls } from "./use-guided-timer";

/** Holding the big button this long resets the timer (AC-10). */
const LONG_PRESS_MS = 600;

export interface GuidedTimerControlProps {
  readonly timer: GuidedTimer;
  readonly controls: GuidedTimerControls;
}

/**
 * The timer on its step (spec 0103 AC-10): a large "Start {n} s timer"
 * button. A tap starts it, then pauses and resumes; a long press, or the
 * separate Reset button (for keyboard and screen reader users), resets it.
 * The remaining seconds and running or paused state are in the button's
 * name and in the status line (AC-18).
 */
export function GuidedTimerControl({ timer, controls }: GuidedTimerControlProps) {
  const t = useTranslations("guidedMode");
  const { state, secondsLeft, toggle, reset } = controls;
  const pressTimer = useRef<number | null>(null);
  const longPressed = useRef(false);

  const clearPress = () => {
    if (pressTimer.current !== null) {
      window.clearTimeout(pressTimer.current);
      pressTimer.current = null;
    }
  };

  const label =
    state.status === "idle"
      ? t("timerStart", { seconds: timer.seconds })
      : state.status === "running"
        ? t("timerRunning", { seconds: secondsLeft })
        : state.status === "paused"
          ? t("timerPaused", { seconds: secondsLeft })
          : t("timerDone");

  const status =
    state.status === "running"
      ? t("timerStatusRunning", { seconds: secondsLeft })
      : state.status === "paused"
        ? t("timerStatusPaused", { seconds: secondsLeft })
        : null;

  return (
    <div className="flex flex-col items-start gap-two">
      <Button
        onClick={() => {
          // The click after a long press is the release, not a tap.
          if (longPressed.current) {
            longPressed.current = false;
            return;
          }
          toggle();
        }}
        onPointerDown={() => {
          longPressed.current = false;
          clearPress();
          pressTimer.current = window.setTimeout(() => {
            longPressed.current = true;
            reset();
          }, LONG_PRESS_MS);
        }}
        onPointerUp={clearPress}
        onPointerLeave={clearPress}
        onPointerCancel={clearPress}
        onContextMenu={(event) => event.preventDefault()}
        disabled={state.status === "done"}
        aria-pressed={state.status === "running"}
        className="min-h-16 min-w-48 touch-manipulation text-subheading select-none"
      >
        <span className="tabular-nums">{label}</span>
      </Button>
      {status && <p className="text-body leading-body text-text-muted tabular-nums">{status}</p>}
      {state.status !== "idle" && (
        <Button variant="secondary" onClick={reset} className="min-h-12 min-w-24">
          {t("timerReset")}
        </Button>
      )}
    </div>
  );
}

export interface GuidedTimerPillProps {
  readonly controls: GuidedTimerControls;
  readonly onJump: () => void;
}

/** A running, paused, or done timer, shown on every other step; a tap jumps back to it (AC-10). */
export function GuidedTimerPill({ controls, onJump }: GuidedTimerPillProps) {
  const t = useTranslations("guidedMode");
  const { state, secondsLeft } = controls;
  if (state.status === "idle") {
    return null;
  }
  const text =
    state.status === "done"
      ? t("timerDone")
      : state.status === "paused"
        ? t("timerPillPaused", { seconds: secondsLeft })
        : t("timerPill", { seconds: secondsLeft });
  return (
    <button
      type="button"
      onClick={onJump}
      aria-label={t("timerPillLabel", { status: text })}
      className={`inline-flex min-h-12 items-center gap-two self-start rounded-full border px-four text-label font-medium tabular-nums ${
        state.status === "done"
          ? "border-accent bg-accent text-accent-text"
          : "border-border bg-surface text-text hover:border-border-hover"
      }`}
    >
      <span aria-hidden="true">⏱</span>
      {text}
    </button>
  );
}
