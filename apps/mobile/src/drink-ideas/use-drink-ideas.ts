import { useInfiniteQuery, useQuery } from "@tanstack/react-query";
import {
  DRINK_IDEAS_PAGE_SIZE,
  drinkIdeasHiddenByGear,
  fetchDrinkIdeaMatches,
} from "@bartendingapp/shared";
import { useActiveLocale } from "@/i18n";
import { supabase } from "@/lib/supabase";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";
import { useGearListState } from "@/pantry/use-gear";
import { useTasteProfileState } from "@/taste-profile/use-taste-profile";
import { drinkIdeasQueryKey, drinkIdeasQueryKeyPrefix } from "./query-keys";

export { drinkIdeasQueryKey, drinkIdeasQueryKeyPrefix };

// Spec 0038 AC-5: the Drink ideas screen enables this only once the pantry
// loaded with at least one item, so an empty pantry sends no match query.
// Spec 0075 AC-12: the first fetch waits for the gear query and carries the
// gear labels and filter from the start.
export function useDrinkIdeas({ enabled = true }: { enabled?: boolean } = {}) {
  const locale = useActiveLocale();
  const { mocktailsOnly, ready } = useMocktailsQuery();
  const gear = useGearListState();
  // Spec 0081 AC-13, AC-21: ranked by the taste profile, refetched when it changes.
  const taste = useTasteProfileState();

  return useInfiniteQuery({
    queryKey: drinkIdeasQueryKey(locale, mocktailsOnly, gear.gearKey, taste.tasteKey),
    queryFn: ({ pageParam }) =>
      fetchDrinkIdeaMatches(supabase, {
        pageLimit: DRINK_IDEAS_PAGE_SIZE,
        pageOffset: pageParam,
        locale,
        mocktailsOnly,
        useGear: gear.useGear,
      }),
    initialPageParam: 0,
    getNextPageParam: (lastPage, allPages) =>
      lastPage.length < DRINK_IDEAS_PAGE_SIZE ? undefined : allPages.length * DRINK_IDEAS_PAGE_SIZE,
    enabled: enabled && ready && gear.settled && taste.settled,
  });
}

/**
 * Spec 0075 AC-11: whether gear hid every drink idea, for an empty page 1
 * with the filter on. Not gated on the optimistic toggle once fetched: the
 * probe is keyed to the saved row, so after "Show all drinks" the gear empty
 * state holds until the list refetches.
 */
export function useDrinkIdeasGearEmpty(firstPageEmpty: boolean) {
  const locale = useActiveLocale();
  const { mocktailsOnly } = useMocktailsQuery();
  const gear = useGearListState();
  const probeWanted = firstPageEmpty && gear.useGear && gear.filterOn;
  const probe = useQuery({
    queryKey: [
      ...drinkIdeasQueryKeyPrefix,
      "gearProbe",
      locale,
      { mocktailsOnly, gearKey: gear.gearKey },
    ],
    queryFn: () => drinkIdeasHiddenByGear(supabase, { locale, mocktailsOnly }),
    enabled: probeWanted,
  });
  return {
    hidEverything: firstPageEmpty && gear.useGear && probe.data === true,
    pending: probeWanted && probe.isPending,
  };
}
