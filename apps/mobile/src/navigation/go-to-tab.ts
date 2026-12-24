import { router } from "expo-router";

// Spec 0102: the only way to reach a tab path. No single router method works
// from both places in Expo Router 57: from a stack screen, push, navigate, and
// replace all stack a second (tabs) route, so dismissTo is right; from a tab
// screen, dismissTo reaches the tab router, which ignores it, so navigate is
// right. `canDismiss()` is true exactly when a stack screen sits above
// (tabs), because no tab nests its own stack (spec 0102 Key invariants).

// The six tabs, one source for these types and the route test, which asserts
// it equals the files in src/app/(tabs)/. Written by hand: typed routes only
// exist after the dev server generates them.
export const TAB_PATHS = [
  "/",
  "/search",
  "/pantry",
  "/shopping-list",
  "/drink-ideas",
  "/popular",
] as const;

export type TabPath = (typeof TAB_PATHS)[number];

export type TabHref =
  TabPath | { readonly pathname: TabPath; readonly params?: Readonly<Record<string, string>> };

export type TabMethod = "dismissTo" | "navigate";

export const tabMethod = (canDismiss: boolean): TabMethod =>
  canDismiss ? "dismissTo" : "navigate";

// From anywhere: a tab screen, a stack screen, a shared component, an effect.
export function goToTab(href: TabHref): void {
  if (tabMethod(router.canDismiss()) === "dismissTo") {
    router.dismissTo(href);
  } else {
    router.navigate(href);
  }
}

// Only for a stack screen: the back button's home fallback (nothing behind,
// canDismiss() false, so goToTab would navigate and put the tabs on top, while
// a dismissTo that finds no (tabs) replaces the screen), and the Bartender Mode
// guard, which redirects during the first render, before canDismiss() is
// current. dismissTo itself reads the live navigation state.
export function dismissToTab(href: TabHref): void {
  router.dismissTo(href);
}
