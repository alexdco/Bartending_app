// Spec 0114 AC-6: NetInfo drives TanStack's onlineManager, so the app has one
// online signal. The QueryClient keeps `networkMode: "always"`, so this
// signal pauses nothing: it only feeds the offline UI, the detail query's
// retry rule, and the mutation guards.
import NetInfo, { type NetInfoState } from "@react-native-community/netinfo";
import { onlineManager } from "@tanstack/react-query";
import { useSyncExternalStore } from "react";

type Reachability = Pick<NetInfoState, "isConnected" | "isInternetReachable">;

/**
 * Offline when NetInfo says there is no connection, or a connection with no
 * internet behind it (bar Wi-Fi behind a captive portal). A `null` reading
 * (not known yet) counts as online, today's behavior.
 */
export const isOnlineReading = ({ isConnected, isInternetReachable }: Reachability): boolean =>
  isConnected !== false && isInternetReachable !== false;

let hasReading = false;

/** True once NetInfo has reported at least once (the prefetch waits for it, AC-5). */
export const hasNetInfoReading = (): boolean => hasReading;

/** Wires NetInfo into onlineManager. Call once, at module load of the root layout. */
export function startOnlineStatus(): void {
  onlineManager.setEventListener((setOnline) =>
    NetInfo.addEventListener((state) => {
      hasReading = true;
      setOnline(isOnlineReading(state));
    }),
  );
}

export const isOnlineNow = (): boolean => onlineManager.isOnline();

const subscribe = (onChange: () => void): (() => void) => onlineManager.subscribe(onChange);

/** Re-renders when the app goes online or offline. */
export const useIsOnline = (): boolean => useSyncExternalStore(subscribe, isOnlineNow, isOnlineNow);
