import type { Locale } from "@bartendingapp/shared";

/** Every drink ideas list; invalidating it refreshes them all. */
export const drinkIdeasQueryKeyPrefix = ["drinkIdeas"] as const;

// Spec 0063 AC-5: the mode is part of the key. Spec 0075 AC-13: so is
// gearKey ("off" or the gear row's updated_at).
export function drinkIdeasQueryKey(locale: Locale, mocktailsOnly: boolean, gearKey = "off") {
  return [...drinkIdeasQueryKeyPrefix, locale, { mocktailsOnly, gearKey }] as const;
}
