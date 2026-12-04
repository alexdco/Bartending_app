import type { Locale } from "@bartendingapp/shared";

/** Every drink ideas list; invalidating it refreshes them all. */
export const drinkIdeasQueryKeyPrefix = ["drinkIdeas"] as const;

/**
 * Spec 0075 AC-13: the key includes gearKey ("off" or the gear row's
 * updated_at). Spec 0081 AC-21: and tasteKey ("none" or the taste profile's
 * updated_at), since the order follows the profile.
 */
export function drinkIdeasQueryKey(
  locale: Locale,
  mocktailsOnly: boolean,
  gearKey = "off",
  tasteKey = "none",
) {
  return [...drinkIdeasQueryKeyPrefix, locale, { mocktailsOnly, gearKey, tasteKey }] as const;
}
