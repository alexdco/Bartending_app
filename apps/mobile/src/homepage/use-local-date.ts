import { useEffect, useState } from "react";
import { AppState } from "react-native";
import { toLocalIsoDate } from "@bartendingapp/shared";

// Spec 0080 AC-2: the device's local date for the daily card and seasonal
// row. Set on mount and checked again whenever the app returns to the
// foreground, so an app left open past midnight picks up the new date.
// Setting the same string again is a no op for React, so the queries only
// refetch when the date actually changes.
export function useLocalDate(): string | null {
  const [localDate, setLocalDate] = useState<string | null>(null);

  useEffect(() => {
    const refresh = () => setLocalDate(toLocalIsoDate(new Date()));

    refresh();
    const subscription = AppState.addEventListener("change", (state) => {
      if (state === "active") {
        refresh();
      }
    });

    return () => subscription.remove();
  }, []);

  return localDate;
}
