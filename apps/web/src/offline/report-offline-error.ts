// One reporting function for the offline feature (spec 0086 AC-18): at most
// one report per kind per session. Console only until Sentry lands on web
// (feature 20), when this sends to Sentry with the `offline` tag.

export type OfflineErrorKind = "sw-register" | "persist-write";

const reported = new Set<OfflineErrorKind>();

export function reportOfflineError(kind: OfflineErrorKind, error: unknown): void {
  if (reported.has(kind)) return;
  reported.add(kind);
  console.error(`[offline] ${kind} failed`, error);
}
