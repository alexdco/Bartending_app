"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";

export interface ScreenWakeLock {
  /** The browser has the Screen Wake Lock API. */
  readonly isSupported: boolean;
  /** The last request was refused (permission, battery saver); a later one may still succeed. */
  readonly refused: boolean;
}

const noSubscription = () => () => {};
const hasWakeLock = () => "wakeLock" in navigator;
// The server cannot know; it renders as supported, so no note flashes on hydration.
const assumeSupported = () => true;

/**
 * The web equivalent of `expo-keep-awake`, on the Screen Wake Lock API. While
 * `active` is true it holds a screen lock, takes it again whenever the tab
 * becomes visible (the browser drops it when the tab is hidden), and
 * releases it when `active` turns false or the screen unmounts, so the lock
 * never leaks to another screen. Used by Quick Build (spec 0023, behind its
 * toggle) and guided mode (spec 0103 AC-11, always on).
 */
export function useScreenWakeLock(active: boolean): ScreenWakeLock {
  const isSupported = useSyncExternalStore(noSubscription, hasWakeLock, assumeSupported);
  const [refused, setRefused] = useState(false);
  const sentinelRef = useRef<WakeLockSentinel | null>(null);

  useEffect(() => {
    if (!active || !isSupported) {
      return;
    }

    let cancelled = false;

    const acquire = async () => {
      if (sentinelRef.current !== null || document.visibilityState !== "visible") {
        return;
      }
      try {
        const sentinel = await navigator.wakeLock.request("screen");
        if (cancelled) {
          void sentinel.release().catch(() => {});
          return;
        }
        sentinelRef.current = sentinel;
        setRefused(false);
        // The browser releases it on its own when the tab is hidden.
        sentinel.addEventListener("release", () => {
          if (sentinelRef.current === sentinel) {
            sentinelRef.current = null;
          }
        });
      } catch {
        // Refused; the next visibility change tries again.
        if (!cancelled) {
          setRefused(true);
        }
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        void acquire();
      }
    };

    void acquire();
    document.addEventListener("visibilitychange", handleVisibilityChange);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", handleVisibilityChange);
      void sentinelRef.current?.release().catch(() => {});
      sentinelRef.current = null;
    };
  }, [active, isSupported]);

  return { isSupported, refused };
}
