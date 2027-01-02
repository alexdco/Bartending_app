// Spec 0114 AC-6: the app's one online signal, TanStack's onlineManager, fed
// by NetInfo (`netinfo-source.ts`). The QueryClient keeps `networkMode:
// "always"`, so this signal pauses nothing: it only feeds the offline UI, the
// detail query's retry rule, and the mutation guards.
import { onlineManager } from "@tanstack/react-query";
import { whenOnline } from "@bartendingapp/shared";
import { useSyncExternalStore } from "react";

export const isOnlineNow = (): boolean => onlineManager.isOnline();

/**
 * Spec 0114 AC-9: the guard at the start of a `mutationFn`. Offline it
 * rejects with the shared offline error, so an optimistic change rolls back
 * and nothing runs or queues.
 */
export const onlineOnly = <TResult>(run: () => Promise<TResult>): Promise<TResult> =>
  whenOnline(run, isOnlineNow);

const subscribe = (onChange: () => void): (() => void) => onlineManager.subscribe(onChange);

/** Re-renders when the app goes online or offline. */
export const useIsOnline = (): boolean => useSyncExternalStore(subscribe, isOnlineNow, isOnlineNow);
