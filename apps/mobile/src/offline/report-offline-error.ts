// Spec 0114 AC-14: one reporting function for offline failures, at most one
// report per kind per app session (module memory, so a relaunch reports
// again). Console only until Sentry lands on mobile.

export type OfflineErrorKind = "persist-read" | "persist-write" | "prefetch";

export type ReportSink = (kind: OfflineErrorKind, error: unknown) => void;

const consoleSink: ReportSink = (kind, error) => {
  // TODO: report to Sentry (tagged feature: offline, fingerprint per kind)
  console.error(`[offline] ${kind} failed`, error);
};

/** Builds a reporter with its own memory of reported kinds; the app uses the default one below. */
export function createOfflineReporter(sink: ReportSink = consoleSink) {
  const reported = new Set<OfflineErrorKind>();
  return (kind: OfflineErrorKind, error: unknown): void => {
    if (reported.has(kind)) return;
    reported.add(kind);
    sink(kind, error);
  };
}

export const reportOfflineError = createOfflineReporter();
