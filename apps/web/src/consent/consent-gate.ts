import type { MocktailsState, WebAgeGateState } from "@/age-gate/age-gate-store";

// Spec 0037 AC-15: the banner waits for a confirmed gate, or an exempt route.
// Spec 0063 AC-13: in mocktails only mode there is no banner and no PostHog
// init, on every route. The mode is read separately from the route based
// state, because an exempt route (/privacy) resolves to "exempt" even in the
// mode. "unknown" (before the client store is read) counts as not allowed.

export function canShowConsentBanner(state: WebAgeGateState, mocktails: MocktailsState): boolean {
  return mocktails === false && (state === "confirmed" || state === "exempt");
}

export function canStartAnalytics(hasConsent: boolean, mocktails: MocktailsState): boolean {
  return hasConsent && mocktails === false;
}
