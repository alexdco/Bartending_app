"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";
import { reportOfflineError } from "./report-offline-error";

/** Spec 0086 AC-1: production builds with the flag on only; `next dev` never registers. */
const OFFLINE_ENABLED =
  process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_OFFLINE_ENABLED === "true";

/**
 * Registers the offline worker at `/sw.js` with scope `/`, then asks it to
 * warm the shells for the current locale (again whenever the locale changes).
 */
export function OfflineRegistration() {
  const locale = useLocale();

  useEffect(() => {
    if (!OFFLINE_ENABLED || !("serviceWorker" in navigator)) return;
    let cancelled = false;
    navigator.serviceWorker
      .register("/sw.js", { scope: "/" })
      .then(() => navigator.serviceWorker.ready)
      .then((registration) => {
        if (!cancelled) registration.active?.postMessage({ type: "warm", locale });
      })
      .catch((error: unknown) => reportOfflineError("sw-register", error));
    return () => {
      cancelled = true;
    };
  }, [locale]);

  return null;
}
