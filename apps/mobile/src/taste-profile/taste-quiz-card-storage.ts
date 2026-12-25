import AsyncStorage from "@react-native-async-storage/async-storage";

// Spec 0081 AC-7: the homepage quiz card's dismissal, per device and never
// synced. AsyncStorage answers asynchronously, so the flag is "unknown"
// until the first read lands, and the card stays hidden until then (no
// flash). A failed read counts as not dismissed; a failed write still hides
// the card for this app session.

export const TASTE_QUIZ_CARD_DISMISSED_KEY = "tasteQuizCardDismissed";

export type DismissedState = "unknown" | boolean;

let state: DismissedState = "unknown";
let loading = false;
const listeners = new Set<() => void>();

function set(next: boolean) {
  if (state === next) return;
  state = next;
  listeners.forEach((listener) => listener());
}

function load() {
  if (loading || state !== "unknown") return;
  loading = true;
  AsyncStorage.getItem(TASTE_QUIZ_CARD_DISMISSED_KEY)
    .then((stored) => {
      // A dismissal during the read wins.
      if (state === "unknown") set(stored === "true");
    })
    .catch(() => {
      if (state === "unknown") set(false);
    });
}

export function readTasteQuizCardDismissed(): DismissedState {
  return state;
}

export function writeTasteQuizCardDismissed(): void {
  set(true);
  AsyncStorage.setItem(TASTE_QUIZ_CARD_DISMISSED_KEY, "true").catch(() => {
    // The in memory state already hides the card for this app session.
  });
}

/** For useSyncExternalStore; starts the stored read on first use. */
export function subscribeTasteQuizCardDismissed(listener: () => void): () => void {
  listeners.add(listener);
  load();
  return () => {
    listeners.delete(listener);
  };
}
