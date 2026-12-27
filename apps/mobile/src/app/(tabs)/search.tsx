import { useEffect, useMemo, useRef, useState } from "react";
import { FlatList, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";

import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { PanelHeader } from "@/components/panel-header";
import { Spinner } from "@/components/spinner";
import { useTabBarSpace } from "@/components/tab-bar-space";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import {
  buildMocktailVersionFilterToggledEvent,
  buildSearchPerformedEvent,
  buildSearchSortChangedEvent,
  type AlcoholicStatusFilter,
  type RecipeSearchResult,
  type SearchSort,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { RecipeRow } from "@/recipes/recipe-row";
import { SearchField } from "@/recipes/search-field";
import { SortTabs } from "@/recipes/sort-tabs";
import { useSearchSort, useSearchSortDefaults } from "@/recipes/search-sort-context";
import { useGearHiddenProbe, useRecipeSearch } from "@/recipes/use-recipe-search";
import { useMocktailVersionAvailable } from "@/recipes/use-mocktail-version-available";
import { useGearListState } from "@/pantry/use-gear";
import { GearEmptyState } from "@/pantry/gear-empty-state";
import { GearFilterChip } from "@/pantry/gear-filter-chip";
import { useMocktailsOnly, useMocktailsQuery } from "@/mocktails/mocktails-context";
import { SubmitRecipePrompt } from "@/submissions/submission-prompts";
import { useTasteProfileState } from "@/taste-profile/use-taste-profile";

const STATUS_FILTERS: { value: AlcoholicStatusFilter; label: string }[] = [
  { value: "alcoholic", label: "Alcoholic" },
  { value: "non_alcoholic", label: "Non alcoholic" },
  { value: "optional", label: "Optional alcohol" },
];

const DEBOUNCE_MS = 300;

export default function SearchScreen() {
  const theme = useTheme();
  const tabBarSpace = useTabBarSpace();
  const router = useRouter();
  const { t } = useTranslation();
  // Spec 0061 AC-10: the sort lives above the navigator, so it survives back.
  const [sort, setSort] = useSearchSort();
  const { userTouchedSort, defaultApplied, applyDefault } = useSearchSortDefaults();
  // Spec 0081: whether a profile exists drives the For you option and default.
  const taste = useTasteProfileState();
  const hasProfile = taste.status === "exists";
  const listRef = useRef<FlatList<RecipeSearchResult>>(null);
  const [inputValue, setInputValue] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  const [statusFilter, setStatusFilter] = useState<AlcoholicStatusFilter | null>(null);
  // Spec 0063 AC-5: no status chips in mocktails only mode or with the adult
  // "Mocktails only" toggle on; useRecipeSearch
  // also ignores any status left in state.
  const { mocktailsOnly, ready: mocktailsReady } = useMocktailsQuery();
  const mocktailsMode = useMocktailsOnly();
  // Spec 0097 AC-3 to AC-5: the "Mocktail versions" chip. Local state only,
  // so it resets when you leave search. It renders, and its parameter is
  // sent, only when the availability call returned true, and never in
  // mocktails only mode or under the adult mocktails filter (AC-2).
  const [chosenMocktailVersion, setChosenMocktailVersion] = useState(false);
  const mocktailVersionAvailable = useMocktailVersionAvailable({
    enabled: mocktailsReady && !mocktailsOnly,
  });
  const showMocktailVersionChip = mocktailsReady && !mocktailsOnly && mocktailVersionAvailable;
  const mocktailVersionOnly = showMocktailVersionChip && chosenMocktailVersion;
  // AC-4: the chip and a status filter are never on together.
  const handleMocktailVersionChange = (selected: boolean) => {
    // AC-17: a flip of the chip itself; a status pick turning it off is not one.
    const event = buildMocktailVersionFilterToggledEvent({ enabled: selected, platform: "mobile" });
    track(event.name, event.properties);
    setChosenMocktailVersion(selected);
    if (selected) {
      setStatusFilter(null);
    }
  };
  const handleStatusChange = (filter: AlcoholicStatusFilter, selected: boolean) => {
    setStatusFilter(selected ? filter : null);
    if (selected) {
      setChosenMocktailVersion(false);
    }
  };

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(inputValue.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [inputValue]);

  // Spec 0075 AC-12: no server render here, so the first fetch waits for the
  // gear query and carries the gear labels and filter from the start. The key
  // follows the saved row (its updated_at), so an optimistic change refetches
  // only once the save lands and invalidates (AC-13).
  const gear = useGearListState();

  // Spec 0081 AC-10: the first time this session the profile resolves as
  // existing, and the user has not picked a sort yet, the sort becomes For
  // you. Not a user change: no analytics event.
  useEffect(() => {
    if (!defaultApplied && !userTouchedSort && hasProfile && sort !== "for_you") {
      applyDefault("for_you");
    }
  }, [defaultApplied, userTouchedSort, hasProfile, sort, applyDefault]);

  // Spec 0081 AC-10: For you with no profile (after a reset) falls back to
  // Popular, once the profile is confirmed gone. The list already reads
  // Popular meanwhile, so no For you fetch runs without a profile.
  const profileGone = sort === "for_you" && taste.status === "none";
  useEffect(() => {
    if (profileGone) applyDefault("popular");
  }, [profileGone, applyDefault]);
  const effectiveSort: SearchSort = profileGone ? "popular" : sort;

  // While the For you default may still apply (or For you is active), the
  // first fetch waits for the profile, so the list never loads Popular and
  // then reorders, and a taste ranked list is never cached under "none".
  const waitingForTaste =
    !taste.settled && (effectiveSort === "for_you" || (!userTouchedSort && !defaultApplied));

  const { data, error, isPending, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } =
    useRecipeSearch({
      query: debouncedQuery,
      statusFilter,
      sort: effectiveSort,
      mocktailVersionOnly,
      useGear: gear.useGear,
      gearKey: gear.gearKey,
      // Spec 0081 AC-21: only For you reads the profile.
      tasteKey: effectiveSort === "for_you" ? taste.tasteKey : "none",
      enabled: gear.settled && !waitingForTaste,
    });

  const handleSortChange = (next: SearchSort) => {
    const event = buildSearchSortChangedEvent({
      from: effectiveSort,
      to: next,
      has_query: debouncedQuery !== "",
    });
    track(event.name, event.properties);
    setSort(next);
    listRef.current?.scrollToOffset({ offset: 0, animated: false });
  };

  const results = useMemo<RecipeSearchResult[]>(() => data?.pages.flat() ?? [], [data]);

  // Spec 0075 AC-11: on an empty page 1 with the gear filter on, a probe
  // without gear says whether gear hid every match. Not gated on the
  // (optimistic) toggle: the probe is keyed to the saved row, so after "Show
  // all drinks" this state holds until the refetch replaces it.
  const firstPageEmpty = !isPending && !error && results.length === 0;
  const gearProbe = useGearHiddenProbe({
    query: debouncedQuery,
    statusFilter,
    sort: effectiveSort,
    mocktailVersionOnly,
    gearKey: gear.gearKey,
    enabled: firstPageEmpty && gear.useGear && gear.filterOn,
  });
  const gearHidEverything = firstPageEmpty && gear.useGear && gearProbe.data === true;
  const gearProbePending = firstPageEmpty && gear.useGear && gear.filterOn && gearProbe.isPending;

  const lastFiredQueryRef = useRef<string | null>(null);

  useEffect(() => {
    if (!debouncedQuery || isPending || isFetchingNextPage) {
      return;
    }
    // Spec 0061 AC-13: once per query and sort, so a sort change fires again.
    const firedKey = `${debouncedQuery}:${effectiveSort}`;
    if (lastFiredQueryRef.current === firedKey) {
      return;
    }

    const firstPage = data?.pages[0];
    if (!firstPage) {
      return;
    }

    lastFiredQueryRef.current = firedKey;
    const event = buildSearchPerformedEvent({
      query: debouncedQuery,
      result_count: firstPage.length,
      sort: effectiveSort,
    });
    track(event.name, event.properties);
  }, [debouncedQuery, effectiveSort, data, isPending, isFetchingNextPage]);

  return (
    <View style={[styles.container, { backgroundColor: theme.bg }]}>
      <PanelHeader title={t("search.title")}>
        <View style={styles.field}>
          <SearchField value={inputValue} onChangeText={setInputValue} />
        </View>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={styles.filters}
        >
          {/* Spec 0075 AC-8: shown once tools are set; works in mocktails mode too (AC-15). */}
          <GearFilterChip short surface="search" />
          {!mocktailsOnly &&
            STATUS_FILTERS.map((filter) => (
              <Chip
                key={filter.value}
                selected={statusFilter === filter.value}
                onSelectedChange={(selected) => handleStatusChange(filter.value, selected)}
              >
                {filter.label}
              </Chip>
            ))}
          {/* Spec 0097 AC-3: next to the status filter; never in mocktails mode. */}
          {showMocktailVersionChip && (
            <Chip selected={mocktailVersionOnly} onSelectedChange={handleMocktailVersionChange}>
              {t("search.mocktailVersionsChip")}
            </Chip>
          )}
        </ScrollView>
      </PanelHeader>

      <View style={styles.sort}>
        <SortTabs
          label={t("search.sortLabel")}
          options={[
            { value: "popular", label: t("search.sortPopular") },
            { value: "az", label: t("search.sortAz") },
            // Spec 0081 AC-10: only when a profile exists.
            ...(hasProfile ? [{ value: "for_you" as const, label: t("search.sortForYou") }] : []),
          ]}
          value={effectiveSort}
          onValueChange={handleSortChange}
        />
        {/* Spec 0081 AC-11. */}
        {effectiveSort === "for_you" && (
          <View style={styles.note}>
            <Text variant="bodySmall" muted>
              {t("search.forYouNote")}
            </Text>
            <Pressable
              accessibilityRole="link"
              hitSlop={8}
              onPress={() => router.push("/taste-profile")}
            >
              <Text variant="bodySmall" style={[styles.noteLink, { color: theme.accent }]}>
                {t("search.forYouNoteEdit")}
              </Text>
            </Pressable>
          </View>
        )}
      </View>

      {error ? (
        <EmptyState
          title="Something went wrong"
          description="We couldn't load recipes. Check your connection and try again."
          action={<Button onPress={() => refetch()}>Retry</Button>}
        />
      ) : isPending || gearProbePending ? (
        <View style={styles.centered}>
          <Spinner label="Loading recipes" />
        </View>
      ) : gearHidEverything ? (
        // Spec 0075 AC-11: gear hid every match.
        <GearEmptyState />
      ) : (
        <FlatList
          ref={listRef}
          data={results}
          keyExtractor={(item) => item.id}
          keyboardShouldPersistTaps="handled"
          contentContainerStyle={[styles.list, { paddingBottom: tabBarSpace }]}
          renderItem={({ item }) => (
            <RecipeRow recipe={item} mocktailVersion={mocktailVersionOnly} />
          )}
          onEndReachedThreshold={0.5}
          onEndReached={() => {
            if (hasNextPage && !isFetchingNextPage) {
              fetchNextPage();
            }
          }}
          ListEmptyComponent={
            mocktailsOnly ? (
              <EmptyState title={t("search.mocktailsEmpty")} />
            ) : (
              <EmptyState
                title="No recipes found"
                description="Try a different search or filter."
              />
            )
          }
          ListFooterComponent={
            isFetchingNextPage ? (
              <View style={styles.centered}>
                <Spinner label="Loading more recipes" />
              </View>
            ) : !hasNextPage && !mocktailsMode ? (
              // Spec 0064 AC-21: ends the results and follows the empty state;
              // hidden in mocktails only mode (AC-20).
              <SubmitRecipePrompt />
            ) : null
          }
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  field: {
    paddingHorizontal: Spacing.four,
  },
  sort: {
    paddingHorizontal: Spacing.four,
    paddingTop: Spacing.two,
  },
  note: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.one,
  },
  noteLink: {
    textDecorationLine: "underline",
  },
  filters: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
  },
  list: {
    paddingHorizontal: Spacing.four,
  },
  centered: {
    alignItems: "center",
    paddingVertical: Spacing.six,
  },
});
