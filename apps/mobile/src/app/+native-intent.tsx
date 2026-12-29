import { parseSharedRecipeLink, SHARED_LINK_HOSTS, toAppPath } from "@bartendingapp/shared";

import { flushPendingLinkOpen, notePendingLinkOpen } from "@/analytics/link-open";

// Spec 0105: a shared web recipe link (`https://<host>/<locale>/recipes/<slug>-<uuid>`)
// opens the app on `/recipe/{id}`, and a creator link
// (`https://<host>/<locale>/creators/<publicId>`) on `/creator/{publicId}`
// (spec 0110 AC-16). Anything that isn't one of our links
// (`cocktailist://`, `exp://`, the app's own paths) passes through unchanged
// (AC-10). Expo Router may crash on a throw here; the parser is total, and the
// analytics call is guarded so it can never block navigation.
export function redirectSystemPath({ path, initial }: { path: string; initial: boolean }): string {
  // Spec 0105 build step 1: record what `path` holds on a cold and a warm
  // start during the live proof, then remove this log.
  if (__DEV__) {
    console.log("[native-intent]", { path, initial });
  }
  const target = parseSharedRecipeLink(path, SHARED_LINK_HOSTS);
  if (target === null) {
    return path;
  }
  if (target.kind === "recipe") {
    try {
      notePendingLinkOpen(target.id);
      // Already started (age confirmed earlier): sends now. Otherwise the
      // root layout sends it once analytics starts (AC-11).
      flushPendingLinkOpen();
    } catch (error) {
      console.error("Failed to record the shared link open", error);
    }
  }
  return toAppPath(target);
}
