"use client";

import { useEffect, useRef } from "react";
import {
  buildSyrupWindowWarningShownEvent,
  syrupStateCounts,
  type PantryItem,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";

/**
 * Spec 0082 AC-16: `syrup_window_warning_shown` once per pantry screen mount,
 * judged on the first successful load, and only when a tracked syrup is past
 * or near its window. The ref guards it, so refetches after mutations never
 * fire it again.
 */
export function useSyrupWarningShown(items: readonly PantryItem[] | undefined, today: string) {
  const judged = useRef(false);

  useEffect(() => {
    if (judged.current || items === undefined) return;
    judged.current = true;
    const { pastCount, soonCount } = syrupStateCounts(items, today);
    if (pastCount > 0 || soonCount > 0) {
      const event = buildSyrupWindowWarningShownEvent({
        past_count: pastCount,
        soon_count: soonCount,
        platform: "web",
      });
      track(event.name, event.properties);
    }
  }, [items, today]);
}
