"use client";

import { guidedResumeEntry, readGuidedResume, type GuidedResume } from "@bartendingapp/shared";

// Spec 0103 AC-12 on web: guided progress lives in `sessionStorage`, so it is
// per tab and never leaves the device. Every call swallows storage errors
// (private mode, a full quota): resume is a convenience, never a failure.

function storage(): Storage | null {
  try {
    return typeof window === "undefined" ? null : window.sessionStorage;
  } catch {
    return null;
  }
}

/** The entry under `key`, or null. A stale or corrupt value is deleted as it is read. */
export function loadGuidedResume(key: string, now: Date = new Date()): GuidedResume | null {
  const store = storage();
  if (store === null) return null;
  try {
    const raw = store.getItem(key);
    const entry = readGuidedResume(raw, now);
    if (raw !== null && (entry === null || entry.key !== key)) {
      store.removeItem(key);
      return null;
    }
    return entry;
  } catch {
    return null;
  }
}

export function saveGuidedResume(
  input: Omit<GuidedResume, "savedAt">,
  now: Date = new Date(),
): void {
  try {
    storage()?.setItem(input.key, JSON.stringify(guidedResumeEntry(input, now)));
  } catch {
    // Ignored: see above.
  }
}

export function clearGuidedResume(key: string): void {
  try {
    storage()?.removeItem(key);
  } catch {
    // Ignored: see above.
  }
}
