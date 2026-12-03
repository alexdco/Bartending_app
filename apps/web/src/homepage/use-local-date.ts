"use client";

import { useEffect, useState } from "react";
import { toLocalIsoDate } from "@bartendingapp/shared";

// Spec 0080 AC-2: the device's local date for the daily card and seasonal
// row. Null during server render and the first client render (so the HTML
// matches and there is no hydration mismatch), set on mount, and checked
// again whenever the tab regains focus or becomes visible, so a page left
// open past midnight picks up the new date. Setting the same string again
// is a no op for React, so the queries only refetch when the date changes.
export function useLocalDate(): string | null {
  const [localDate, setLocalDate] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => setLocalDate(toLocalIsoDate(new Date()));
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") {
        refresh();
      }
    };

    refresh();
    window.addEventListener("focus", refresh);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      window.removeEventListener("focus", refresh);
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, []);

  return localDate;
}
