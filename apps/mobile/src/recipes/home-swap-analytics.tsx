import { createContext, useContext, useRef, type ReactNode, type RefObject } from "react";
import { INITIAL_HOME_SWAP_ANALYTICS, type HomeSwapAnalyticsState } from "@bartendingapp/shared";

// Spec 0111 AC-11: what one recipe screen has sent. Held above the screen's
// loading branch, so a locale change (which refetches the recipe and remounts
// the ingredient list) never sends home_swaps_shown or home_swaps_opened again.

type AnalyticsRef = RefObject<HomeSwapAnalyticsState>;

const HomeSwapAnalyticsContext = createContext<AnalyticsRef | null>(null);

/** Key it by recipe id: another recipe starts fresh. */
export function HomeSwapAnalyticsProvider({ children }: { readonly children: ReactNode }) {
  const state = useRef<HomeSwapAnalyticsState>(INITIAL_HOME_SWAP_ANALYTICS);
  return (
    <HomeSwapAnalyticsContext.Provider value={state}>{children}</HomeSwapAnalyticsContext.Provider>
  );
}

/** The screen's state when inside a provider, else one held by the caller's mount. */
export function useHomeSwapAnalytics(): AnalyticsRef {
  const shared = useContext(HomeSwapAnalyticsContext);
  const own = useRef<HomeSwapAnalyticsState>(INITIAL_HOME_SWAP_ANALYTICS);
  return shared ?? own;
}
