// Spec 0081 AC-7: the homepage quiz card's dismissal, per device and never
// synced. Blocked storage (private mode) falls back to memory for this page
// load, so Dismiss still hides the card now.

export const TASTE_QUIZ_CARD_DISMISSED_KEY = "tasteQuizCardDismissed";

let memoryDismissed = false;
const listeners = new Set<() => void>();

export function readTasteQuizCardDismissed(): boolean {
  if (memoryDismissed) return true;
  try {
    return window.localStorage.getItem(TASTE_QUIZ_CARD_DISMISSED_KEY) === "true";
  } catch {
    return false;
  }
}

export function writeTasteQuizCardDismissed(): void {
  memoryDismissed = true;
  try {
    window.localStorage.setItem(TASTE_QUIZ_CARD_DISMISSED_KEY, "true");
  } catch {
    // The memory fallback already hides the card for this page load.
  }
  listeners.forEach((listener) => listener());
}

/** For useSyncExternalStore; returns the unsubscribe. */
export function subscribeTasteQuizCardDismissed(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
