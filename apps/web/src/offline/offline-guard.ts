// Spec 0086 AC-10: no edit runs or queues while offline. Each guarded
// mutation hook spreads `offlineGuarded` into its options and starts its
// mutationFn with `whenOnline`, so a keyboard or programmatic call is
// refused too, not only the disabled button.

/** The error a guarded mutation fails with while offline. Its message is the key. */
export const OFFLINE_ERROR_MESSAGE = "offline";

const OFFLINE_ERROR_NAME = "OfflineError";

export const offlineError = (): Error =>
  Object.assign(new Error(OFFLINE_ERROR_MESSAGE), { name: OFFLINE_ERROR_NAME });

export const isOfflineError = (error: unknown): boolean =>
  error instanceof Error && error.name === OFFLINE_ERROR_NAME;

export const isBrowserOffline = (): boolean =>
  typeof navigator !== "undefined" && navigator.onLine === false;

/**
 * Runs `run` only while online; offline it fails at once with
 * `offlineError()`, so TanStack's `onError` rolls back any optimistic change.
 */
export const whenOnline = <TResult>(
  run: () => Promise<TResult>,
  isOnline: () => boolean = () => !isBrowserOffline(),
): Promise<TResult> => (isOnline() ? run() : Promise.reject(offlineError()));

/**
 * TanStack's default `networkMode: "online"` pauses a mutation offline and
 * runs it on reconnect. `"always"` lets the guard refuse it instead, so
 * nothing is queued.
 */
export const offlineGuarded = { networkMode: "always" } as const;
