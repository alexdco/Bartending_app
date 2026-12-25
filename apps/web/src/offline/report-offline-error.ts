// One reporting function for the offline feature (spec 0086 AC-18): at most
// one report per kind per browser session (the tab's sessionStorage, so a
// full page load doesn't report again). Console only until Sentry lands on
// web (feature 20), when this sends to Sentry with the `offline` tag.

export type OfflineErrorKind = "sw-register" | "persist-write";

export const OFFLINE_ERROR_TAG = "offline";

const reportedKey = (kind: OfflineErrorKind): string => `offlineErrorReported:${kind}`;

/** Holds the kinds already reported, in sessionStorage, else in memory (storage blocked). */
export interface ReportedStore {
  readonly has: (kind: OfflineErrorKind) => boolean;
  readonly add: (kind: OfflineErrorKind) => void;
}

export function createReportedStore(storage: Storage | null): ReportedStore {
  const memory = new Set<OfflineErrorKind>();
  return {
    has: (kind) => {
      if (memory.has(kind)) return true;
      try {
        return storage?.getItem(reportedKey(kind)) === "1";
      } catch {
        return false;
      }
    },
    add: (kind) => {
      memory.add(kind);
      try {
        storage?.setItem(reportedKey(kind), "1");
      } catch {
        // Memory alone still keeps this page load to one report.
      }
    },
  };
}

const sessionStorageOrNull = (): Storage | null => {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
};

export type ReportSink = (tag: string, kind: OfflineErrorKind, error: unknown) => void;

const consoleSink: ReportSink = (tag, kind, error) =>
  console.error(`[${tag}] ${kind} failed`, error);

/** Builds a reporter over a store and a sink; the app uses the default one below. */
export const createOfflineReporter =
  (store: ReportedStore, sink: ReportSink = consoleSink) =>
  (kind: OfflineErrorKind, error: unknown): void => {
    if (store.has(kind)) return;
    store.add(kind);
    sink(OFFLINE_ERROR_TAG, kind, error);
  };

let defaultReporter: ((kind: OfflineErrorKind, error: unknown) => void) | null = null;

export function reportOfflineError(kind: OfflineErrorKind, error: unknown): void {
  defaultReporter ??= createOfflineReporter(createReportedStore(sessionStorageOrNull()));
  defaultReporter(kind, error);
}
