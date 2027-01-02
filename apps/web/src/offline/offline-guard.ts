// Spec 0086 AC-10: no edit runs or queues while offline. Each guarded
// mutation hook spreads `offlineGuarded` into its options and starts its
// mutationFn with `whenOnline`, so a keyboard or programmatic call is
// refused too, not only the disabled button. The guard itself lives in
// `@bartendingapp/shared` (spec 0114 AC-17); web reads online from the browser.
import { whenOnline as sharedWhenOnline } from "@bartendingapp/shared";

export {
  isOfflineError,
  OFFLINE_ERROR_MESSAGE,
  offlineError,
  offlineGuarded,
} from "@bartendingapp/shared";

export const isBrowserOffline = (): boolean =>
  typeof navigator !== "undefined" && navigator.onLine === false;

/**
 * Runs `run` only while online; offline it fails at once with
 * `offlineError()`, so TanStack's `onError` rolls back any optimistic change.
 */
export const whenOnline = <TResult>(
  run: () => Promise<TResult>,
  isOnline: () => boolean = () => !isBrowserOffline(),
): Promise<TResult> => sharedWhenOnline(run, isOnline);
