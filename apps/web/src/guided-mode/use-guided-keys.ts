"use client";

import { useEffect, useRef } from "react";

/**
 * Each handler is null when its key does nothing here. A null handler
 * leaves the key alone (no preventDefault), so another listener, such as
 * the loaded session's under the loading screen's, still gets it.
 */
export interface GuidedKeyHandlers {
  readonly onNext: (() => void) | null;
  readonly onBack: (() => void) | null;
  /** Null when the current step has no timer. */
  readonly onToggleTimer: (() => void) | null;
  readonly onClose: (() => void) | null;
}

/** Focus in a place you type: keys must not move the steps (AC-7). */
function isTextField(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  if (target.isContentEditable) return true;
  if (target instanceof HTMLTextAreaElement || target instanceof HTMLSelectElement) return true;
  if (target instanceof HTMLInputElement) {
    return !["checkbox", "radio", "button", "submit", "reset", "range"].includes(target.type);
  }
  return false;
}

/**
 * Guided mode's keys on web (spec 0103 AC-7): Right arrow or N goes next,
 * Left arrow or P goes back, T starts or pauses the timer on its step, and
 * Escape closes. Space and Enter keep their normal meaning on a focused
 * button, and nothing happens while focus is in a text field or a modifier
 * key is held.
 */
export function useGuidedKeys(handlers: GuidedKeyHandlers): void {
  // The latest handlers, read at key time, so the listener is added once.
  const latest = useRef(handlers);
  useEffect(() => {
    latest.current = handlers;
  });

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.defaultPrevented || event.altKey || event.ctrlKey || event.metaKey) return;
      if (isTextField(event.target)) return;
      const { onNext, onBack, onToggleTimer, onClose } = latest.current;
      const key = event.key.length === 1 ? event.key.toLowerCase() : event.key;
      const action =
        key === "ArrowRight" || key === "n"
          ? onNext
          : key === "ArrowLeft" || key === "p"
            ? onBack
            : key === "t"
              ? onToggleTimer
              : key === "Escape"
                ? onClose
                : null;
      if (action === null) return;
      event.preventDefault();
      action();
    };
    document.addEventListener("keydown", handleKeyDown);
    return () => document.removeEventListener("keydown", handleKeyDown);
  }, []);
}
