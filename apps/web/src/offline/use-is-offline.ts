"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import {
  FALLBACK_STATUS_MESSAGE,
  INITIAL_OFFLINE_STATE,
  isOffline,
  isServedFallbackMessage,
  nextOfflineState,
  type OfflineEvent,
  type OfflineState,
} from "./offline-status";

// One store per page load (spec 0086 AC-9). The fallback flag is held here,
// not in storage, so it belongs to the page it was raised on and is gone on
// the next full page load.
let state: OfflineState = INITIAL_OFFLINE_STATE;
const listeners = new Set<() => void>();
let detach: (() => void) | null = null;

function dispatch(event: OfflineEvent): void {
  const before = isOffline(state);
  state = nextOfflineState(state, event);
  if (isOffline(state) !== before) listeners.forEach((listener) => listener());
}

/**
 * Listens to the browser and the worker while any component reads the state.
 * The worker can't reliably message a page before React has hydrated, so the
 * page asks it, after its own listener is in place, whether this load was a
 * fallback; the worker answers `served-fallback` if it was.
 */
function attach(): () => void {
  state = { ...state, browserOnline: navigator.onLine };
  const onOnline = () => dispatch("online");
  const onOffline = () => dispatch("offline");
  const onMessage = (event: MessageEvent) => {
    if (isServedFallbackMessage(event.data)) dispatch("served-fallback");
  };
  window.addEventListener("online", onOnline);
  window.addEventListener("offline", onOffline);
  const worker = "serviceWorker" in navigator ? navigator.serviceWorker : null;
  worker?.addEventListener("message", onMessage);
  worker?.controller?.postMessage({ type: FALLBACK_STATUS_MESSAGE });
  return () => {
    window.removeEventListener("online", onOnline);
    window.removeEventListener("offline", onOffline);
    worker?.removeEventListener("message", onMessage);
  };
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  if (detach === null) detach = attach();
  return () => {
    listeners.delete(listener);
    if (listeners.size === 0 && detach !== null) {
      detach();
      detach = null;
    }
  };
}

/** True while offline or on a page served from a saved copy. Always false on the server. */
export function useIsOffline(): boolean {
  return useSyncExternalStore(
    subscribe,
    () => isOffline(state),
    () => false,
  );
}

export interface OfflineLock {
  readonly locked: boolean;
  /** The accessible name for a locked edit control, "Unavailable offline" (AC-10). */
  readonly label: string | undefined;
}

/** What an edit control needs to render disabled while offline (spec 0086 AC-10). */
export function useOfflineLock(): OfflineLock {
  const t = useTranslations("offline");
  const locked = useIsOffline();
  return { locked, label: locked ? t("unavailable") : undefined };
}
