"use client";

import { useEffect } from "react";
import { useLocale } from "next-intl";
import { reportOfflineError } from "./report-offline-error";
import { offlineCacheNames } from "./cache-names";

/** Spec 0086 AC-1: production builds with the flag on only; `next dev` never registers. */
const OFFLINE_ENABLED =
  process.env.NODE_ENV === "production" && process.env.NEXT_PUBLIC_OFFLINE_ENABLED === "true";

/**
 * The kill switch backup (AC-19): with the worker off, every online page load
 * unregisters any worker on the origin and deletes the offline caches, in
 * case the stub `/sw.js` hasn't reached this browser yet. Only this
 * feature's caches go; nothing else in Cache Storage is touched.
 */
async function removeOfflineWorker(): Promise<void> {
  const registrations = await navigator.serviceWorker.getRegistrations();
  await Promise.all(registrations.map((registration) => registration.unregister()));
  if (!("caches" in window)) return;
  const names = await caches.keys();
  await Promise.all(offlineCacheNames(names).map((name) => caches.delete(name)));
}

/**
 * Registers the offline worker at `/sw.js` with scope `/`, then asks it to
 * warm the shells for the current locale (again whenever the locale changes).
 * With the flag off it removes any worker left from an earlier build.
 */
export function OfflineRegistration() {
  const locale = useLocale();

  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    if (!OFFLINE_ENABLED) {
      if (navigator.onLine) {
        removeOfflineWorker().catch((error: unknown) => console.error("[offline] cleanup", error));
      }
      return;
    }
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
