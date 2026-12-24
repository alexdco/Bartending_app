// The page's offline state (spec 0086 AC-9): the browser says it is offline,
// or the worker answered this page's load with a saved copy. The pure rules
// live here; use-is-offline.ts wires them to the browser.

/** The worker's reply when this page's load fell back to a saved copy. */
export const SERVED_FALLBACK_MESSAGE = "served-fallback";
/** The page asks the worker, once its listener is in place, whether it was a fallback. */
export const FALLBACK_STATUS_MESSAGE = "fallback-status";

const hasType = (data: unknown, type: string): boolean =>
  typeof data === "object" && data !== null && "type" in data && data.type === type;

export const isServedFallbackMessage = (data: unknown): boolean =>
  hasType(data, SERVED_FALLBACK_MESSAGE);

export const isFallbackStatusMessage = (data: unknown): boolean =>
  hasType(data, FALLBACK_STATUS_MESSAGE);

export interface OfflineState {
  readonly browserOnline: boolean;
  /** Belongs to this page load; a new page load from the network starts false. */
  readonly servedFallback: boolean;
}

export const INITIAL_OFFLINE_STATE: OfflineState = { browserOnline: true, servedFallback: false };

export type OfflineEvent = "online" | "offline" | "served-fallback";

/** The `online` event clears the fallback flag too, so the banner goes away. */
export function nextOfflineState(state: OfflineState, event: OfflineEvent): OfflineState {
  switch (event) {
    case "online":
      return { browserOnline: true, servedFallback: false };
    case "offline":
      return { ...state, browserOnline: false };
    case "served-fallback":
      return { ...state, servedFallback: true };
  }
}

export const isOffline = (state: OfflineState): boolean =>
  !state.browserOnline || state.servedFallback;
