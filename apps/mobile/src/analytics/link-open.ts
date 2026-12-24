import { Platform } from "react-native";

import { createPendingLinkOpen } from "./pending-link-open";
import { isAnalyticsStarted, track } from "./posthog-client";

// Spec 0105 AC-11: the app's one pending link store, shared by
// `+native-intent` (note, then flush) and the root layout (flush once
// analytics starts).
const pendingLinkOpen = createPendingLinkOpen({
  isStarted: isAnalyticsStarted,
  send: track,
  platform: Platform.OS === "ios" ? "ios" : "android",
});

export const notePendingLinkOpen = pendingLinkOpen.note;
export const flushPendingLinkOpen = pendingLinkOpen.flush;
