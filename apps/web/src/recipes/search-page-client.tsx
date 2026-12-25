"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { Link, useRouter } from "@/i18n/navigation";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { SegmentedControl } from "@/components/segmented-control";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import {
  buildMocktailVersionFilterToggledEvent,
  buildSearchPerformedEvent,
  buildSearchSortChangedEvent,
  parseSearchSort,
  type AlcoholicStatusFilter,
  type RecipeSearchResult,
  type SearchSort,
} from "@bartendingapp/shared";
import { useGearListState } from "@/pantry/use-gear";
import { GearEmptyState } from "@/pantry/gear-empty-state";
import { GearFilterChip } from "@/pantry/gear-filter-chip";
import { track } from "@/analytics/posthog-client";
import { useMocktailsState } from "@/age-gate/age-gate-store";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { alcoholicStatusKey } from "./format";
import { RecipeCard } from "./recipe-card";
import {
  buildSearchUrl,
  readStoredSearchSort,
  tabStorage,
  writeStoredSearchSort,
} from "./search-url";
import { useGearHiddenProbe, useRecipeSearch } from "./use-recipe-search";
import { useMocktailVersionAvailable } from "./use-mocktail-version-available";
import { SubmitRecipePrompt } from "@/submissions/submit-recipe-prompt";
import { useTasteProfileState } from "@/taste-profile/use-taste-profile";

const STATUS_FILTERS: readonly AlcoholicStatusFilter[] = ["alcoholic", "non_alcoholic", "optional"];

const DEBOUNCE_MS = 300;

export interface SearchPageClientProps {
  initialResults: RecipeSearchResult[];
  /** The sort the server rendered initialResults with (spec 0061 AC-8). */
  initialSort: SearchSort;
}

export function SearchPageClient({ initialResults, initialSort }: SearchPageClientProps) {
  const t = useTranslations("search");
  const tStatus = useTranslations("alcoholicStatus");
  const router = useRouter();
  const searchParams = useSearchParams();
  const initialQuery = searchParams.get("q") ?? "";
  // Spec 0061: the URL is the single source of truth for the sort.
  const sort = parseSearchSort(searchParams.get("sort"));
  const urlQuery = (searchParams.get("q") ?? "").trim();

  const [inputValue, setInputValue] = useState(initialQuery);
  const [debouncedQuery, setDebouncedQuery] = useState(initialQuery);
  const [chosenStatusFilter, setStatusFilter] = useState<AlcoholicStatusFilter | null>(null);
  // Spec 0063 AC-5, AC-19: in mocktails only mode, or with the adult
  // "Mocktails only" toggle on, the status chips are gone and any chosen
  // status is ignored; nothing fetches until both are known.
  const mocktailsState = useMocktailsState();
  const { mocktailsOnly, ready: mocktailsReady } = useMocktailsQuery();
  const statusFilter = mocktailsOnly ? null : chosenStatusFilter;
  // Spec 0097 AC-3 to AC-5: the "Mocktail versions" chip. Local state only
  // (never the URL), so it resets when you leave search. It renders, and its
  // parameter is sent, only when the availability call returned true, and
  // never in mocktails only mode or under the adult mocktails filter (AC-2).
  const [chosenMocktailVersion, setChosenMocktailVersion] = useState(false);
  const mocktailVersionAvailable = useMocktailVersionAvailable({
    enabled: mocktailsReady && !mocktailsOnly,
  });
  const showMocktailVersionChip = mocktailsReady && !mocktailsOnly && mocktailVersionAvailable;
  const mocktailVersionOnly = showMocktailVersionChip && chosenMocktailVersion;
  // AC-4: the chip and a status filter are never on together.
  const handleMocktailVersionChange = (selected: boolean) => {
    // AC-17: a flip of the chip itself; a status pick turning it off is not one.
    const event = buildMocktailVersionFilterToggledEvent({ enabled: selected, platform: "web" });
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
  // Until the filter is known on, the server rendered list may be the full
  // catalog, so it is marked for the CSS to hide in the mode (AC-14) and
  // under the adult toggle (html[data-drinks="mocktails"]).
  const hideInMocktails = mocktailsOnly ? undefined : "hide";
  const fullDrinkList = mocktailsOnly ? undefined : "full";

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(inputValue.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [inputValue]);

  // Typing replaces the current history entry and keeps the sort (AC-8). It
  // only writes when the typed query differs from the URL, so a sort change or
  // a restore is never overwritten by a stale URL.
  useEffect(() => {
    if (debouncedQuery.trim() === urlQuery) {
      return;
    }
    router.replace(buildSearchUrl(debouncedQuery, sort), { scroll: false });
  }, [debouncedQuery, urlQuery, sort, router]);

  // Spec 0081: whether a profile exists drives the For you option and default.
  const taste = useTasteProfileState();
  const hasProfile = taste.status === "exists";

  // Spec 0061 AC-9, spec 0081 AC-10: arriving without a sort param picks the
  // default once per mount: the tab's stored choice, else For you when a
  // profile exists, else Popular. The first render always matches the server
  // (URL sort or Popular); this switches afterwards, waiting for the profile
  // only when nothing is stored. Mount only, so browser back to a Popular
  // entry stays Popular. Not a user change: no analytics event, no history
  // entry.
  const defaultAppliedRef = useRef(false);
  useEffect(() => {
    if (defaultAppliedRef.current) {
      return;
    }
    if (searchParams.has("sort")) {
      defaultAppliedRef.current = true;
      return;
    }
    const stored = readStoredSearchSort(tabStorage());
    if (stored === null && taste.status === "pending") {
      return; // wait for the profile, still once per mount
    }
    defaultAppliedRef.current = true;
    const next = stored !== null ? parseSearchSort(stored) : hasProfile ? "for_you" : "popular";
    if (next !== "popular") {
      router.replace(buildSearchUrl(searchParams.get("q") ?? "", next), { scroll: false });
    }
  }, [searchParams, router, taste.status, hasProfile]);

  // Spec 0081 AC-10: For you with no profile (after a reset, or a stored or
  // shared For you) falls back to Popular, once the profile is confirmed gone.
  useEffect(() => {
    if (sort === "for_you" && taste.status === "none") {
      router.replace(buildSearchUrl(searchParams.get("q") ?? "", "popular"), { scroll: false });
    }
  }, [sort, taste.status, searchParams, router]);

  const handleSortChange = (next: SearchSort) => {
    const event = buildSearchSortChangedEvent({
      from: sort,
      to: next,
      has_query: debouncedQuery !== "",
    });
    track(event.name, event.properties);
    writeStoredSearchSort(tabStorage(), next);
    router.push(buildSearchUrl(debouncedQuery, next), { scroll: false });
    window.scrollTo({ top: 0 });
  };

  const isDefaultQuery =
    debouncedQuery === "" && statusFilter === null && sort === initialSort && !mocktailVersionOnly;

  // Spec 0075 AC-12: the server list renders first; once gear loads and is
  // set, the key moves off "off" and the labelled list replaces it.
  // The list key follows the saved row (its updated_at), so an optimistic
  // change refetches only once the save lands and invalidates (AC-13).
  const gear = useGearListState();

  const { data, error, isPending, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } =
    useRecipeSearch({
      query: debouncedQuery,
      statusFilter,
      sort,
      mocktailsOnly,
      mocktailVersionOnly,
      useGear: gear.useGear,
      gearKey: gear.gearKey,
      // Spec 0081 AC-21: only For you reads the profile.
      tasteKey: sort === "for_you" ? taste.tasteKey : "none",
      // For you waits for the profile, so a taste ranked list is never cached
      // under the "none" key.
      enabled: mocktailsReady && !(sort === "for_you" && taste.status === "pending"),
      // The server list is never the mocktails list (AC-14).
      initialData: isDefaultQuery && !mocktailsOnly ? initialResults : undefined,
    });

  const results = useMemo(() => data?.pages.flat() ?? [], [data]);

  // AC-11: an empty page 1 with the filter on asks whether gear hid matches.
  const firstPageEmpty = !isPending && !error && results.length === 0;
  const gearProbe = useGearHiddenProbe({
    query: debouncedQuery,
    statusFilter,
    sort,
    mocktailsOnly,
    mocktailVersionOnly,
    gearKey: gear.gearKey,
    enabled: mocktailsReady && firstPageEmpty && gear.useGear && gear.filterOn,
  });
  // Not gated on the (optimistic) toggle: the probe is keyed to the saved row,
  // so after "Show all drinks" this state holds until the refetch replaces it.
  const gearHidEverything = firstPageEmpty && gear.useGear && gearProbe.data === true;
  const gearProbePending = firstPageEmpty && gear.useGear && gear.filterOn && gearProbe.isPending;

  const lastFiredQueryRef = useRef<string | null>(null);

  useEffect(() => {
    if (!debouncedQuery || isPending || isFetchingNextPage) {
      return;
    }
    // AC-13: once per query and sort, so a sort change fires again.
    const firedKey = `${debouncedQuery}:${sort}`;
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
      sort,
    });
    track(event.name, event.properties);
  }, [debouncedQuery, sort, data, isPending, isFetchingNextPage]);

  const sentinelRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasNextPage && !isFetchingNextPage) {
          fetchNextPage();
        }
      },
      { rootMargin: "200px" },
    );

    observer.observe(sentinel);
    return () => observer.disconnect();
  }, [hasNextPage, isFetchingNextPage, fetchNextPage]);

  return (
    <div className="flex flex-col gap-four p-six">
      <BackButton />
      <Text variant="display" as="h1">
        {t("title")}
      </Text>
      <Input
        label={t("inputLabel")}
        placeholder={t("inputPlaceholder")}
        value={inputValue}
        onChange={(event) => setInputValue(event.target.value)}
      />
      {!mocktailsOnly && (
        <div
          className="flex flex-wrap gap-two"
          role="group"
          aria-label={t("filterByStatus")}
          data-mocktails="hide"
          data-drink-list="full"
        >
          {STATUS_FILTERS.map((filter) => (
            <Chip
              key={filter}
              selected={statusFilter === filter}
              onSelectedChange={(selected) => handleStatusChange(filter, selected)}
            >
              {tStatus(alcoholicStatusKey(filter))}
            </Chip>
          ))}
        </div>
      )}
      <SegmentedControl
        label={t("sortLabel")}
        options={[
          { value: "popular", label: t("sortPopular") },
          { value: "az", label: t("sortAz") },
          // Spec 0081 AC-10: selectable only with a profile; otherwise a link
          // to the page explaining how to unlock it.
          {
            value: "for_you",
            label: t("sortForYou"),
            href: hasProfile ? undefined : "/search/for-you",
          },
        ]}
        value={sort}
        onValueChange={handleSortChange}
      />
      {/* Spec 0081 AC-11. */}
      {sort === "for_you" && (
        <Text variant="bodySmall" muted>
          {t("forYouNote")}{" "}
          <Link href="/taste-profile" className="text-accent-soft underline">
            {t("forYouNoteEdit")}
          </Link>
        </Text>
      )}
      {/* Spec 0097 AC-3: next to the status filter and "Only my gear". */}
      {showMocktailVersionChip && (
        <div className="flex flex-wrap gap-two" data-mocktails="hide" data-drink-list="full">
          <Chip selected={mocktailVersionOnly} onSelectedChange={handleMocktailVersionChange}>
            {t("mocktailVersionsChip")}
          </Chip>
        </div>
      )}
      {/* Spec 0075 AC-8: shown once tools are set; works in mocktails mode too (AC-15). */}
      <GearFilterChip surface="search" />

      <div
        className="flex flex-col gap-four"
        data-mocktails={hideInMocktails}
        data-drink-list={fullDrinkList}
      >
        {error ? (
          <EmptyState
            title={t("errorTitle")}
            description={t("errorDescription")}
            action={<Button onClick={() => refetch()}>{t("retry")}</Button>}
          />
        ) : isPending || gearProbePending ? (
          <div className="flex justify-center py-six">
            <Spinner label={t("loading")} />
          </div>
        ) : gearHidEverything ? (
          // Spec 0075 AC-11: gear hid every match.
          <GearEmptyState />
        ) : results.length === 0 ? (
          <>
            <EmptyState
              title={t("emptyTitle")}
              description={mocktailsOnly ? t("mocktailsEmpty") : t("emptyDescription")}
            />
            {mocktailsState === false && <SubmitRecipePrompt />}
          </>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-three sm:grid-cols-3 md:grid-cols-4">
              {results.map((recipe) => (
                <RecipeCard key={recipe.id} recipe={recipe} mocktailVersion={mocktailVersionOnly} />
              ))}
            </div>
            <div ref={sentinelRef} className="flex justify-center py-four">
              {isFetchingNextPage && <Spinner label={t("loadingMore")} />}
            </div>
            {/* Spec 0064 AC-21: the prompt ends the results; hidden in mocktails only mode. */}
            {!hasNextPage && mocktailsState === false && <SubmitRecipePrompt />}
          </>
        )}
      </div>
    </div>
  );
}
