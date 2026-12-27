"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import {
  buildRecipeSlugPath,
  buildStarterKit,
  buildStarterKitAddedToListEvent,
  buildStarterKitBudgetChangedEvent,
  buildStarterKitSizeChangedEvent,
  buildStarterKitViewedEvent,
  clampStarterKitSize,
  parseStarterKitBudget,
  formatPriceTierBands,
  parseStarterKitSize,
  raiseBudget,
  splitStarterKitPreview,
  STARTER_KIT_BUDGETS,
  STARTER_KIT_MAX_SIZE,
  STARTER_KIT_MIN_SIZE,
  type Locale,
  type PriceTier,
  type StarterKitBudget,
  type StarterKit,
  type StarterKitMode,
  type StarterKitRow,
} from "@bartendingapp/shared";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { track } from "@/analytics/posthog-client";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { useSession } from "@/auth/use-session";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { usePantry } from "@/pantry/use-pantry";
import { useShoppingList } from "@/shopping-list/use-shopping-list";
import { useAddStarterKitItems } from "./use-add-starter-kit-items";
import { useGuestSessionFailure } from "./use-guest-session-failure";
import { useStarterKitCatalog } from "./use-starter-kit-catalog";

const PLATFORM = "web";

const withId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => new Set([...set, id]);
const withoutId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> =>
  new Set([...set].filter((item) => item !== id));

/** A param as the shared parsers want it: missing, one value, or a repeated param. */
function paramValue(
  searchParams: URLSearchParams,
  name: string,
): string | readonly string[] | undefined {
  const values = searchParams.getAll(name);
  return values.length === 0 ? undefined : values.length === 1 ? values[0] : values;
}

/** Spec 0106 AC-6 and AC-7: the message key per choice and per tier. */
const BUDGET_LABEL_KEYS = {
  any: "budgetAny",
  mid: "budgetMid",
  budget: "budgetBudget",
} as const satisfies Record<StarterKitBudget, string>;

const TIER_LABEL_KEYS = {
  budget: "tierBudget",
  mid: "tierMid",
  premium: "tierPremium",
} as const satisfies Record<PriceTier, string>;

// Spec 0077: the home bar starter kit page.
export function StarterKitPageClient() {
  const t = useTranslations("starterKit");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const size = parseStarterKitSize(paramValue(searchParams, "size"));

  const { mocktailsOnly, ready } = useMocktailsQuery();
  const mode: StarterKitMode = mocktailsOnly ? "mocktail" : "bar";
  // Spec 0106 AC-6: the mocktail kit ignores ?budget (but keeps it in the URL).
  const urlBudget = parseStarterKitBudget(paramValue(searchParams, "budget"));
  const budget: StarterKitBudget = mode === "mocktail" ? "any" : urlBudget;
  const { session } = useSession();
  const guestSession = useGuestSessionFailure();
  const catalog = useStarterKitCatalog();
  const pantry = usePantry();

  const kit = useMemo<StarterKit | null>(
    () =>
      catalog.data && pantry.data
        ? buildStarterKit({
            catalog: catalog.data,
            pantryIngredientIds: pantry.data.map((item) => item.ingredientId),
            locale,
            budget,
          })
        : null,
    // Spec 0106 AC-11: the choice recomputes locally; the size never does.
    [catalog.data, pantry.data, locale, budget],
  );

  // AC-14: once per mount, on the first render that is neither loading nor an error.
  const viewedSent = useRef(false);
  const failed = guestSession.failed || catalog.isError || pantry.isError;
  useEffect(() => {
    if (viewedSent.current || failed || kit === null || !ready) {
      return;
    }
    viewedSent.current = true;
    const event = buildStarterKitViewedEvent({
      kit_size: size,
      mode,
      budget,
      owned_count: kit.ownedCount,
      row_count: kit.complete ? 0 : Math.min(kit.rows.length, size),
      platform: PLATFORM,
    });
    track(event.name, event.properties);
  }, [failed, kit, ready, size, mode, budget]);

  const setSize = (next: number) => {
    const to = clampStarterKitSize(next);
    if (to === size) {
      return;
    }
    const event = buildStarterKitSizeChangedEvent({
      from_size: size,
      to_size: to,
      mode,
      budget,
      platform: PLATFORM,
    });
    track(event.name, event.properties);
    // AC-9: a replace navigation that keeps the locale prefix and other params.
    const params = new URLSearchParams(searchParams.toString());
    params.set("size", String(to));
    router.replace(`${pathname}?${params.toString()}`, { scroll: false });
  };

  // Spec 0106 AC-6: Any price removes the param; every other param (size) is kept.
  const setBudget = (to: StarterKitBudget) => {
    if (to === budget) {
      return;
    }
    const params = new URLSearchParams(searchParams.toString());
    if (to === "any") {
      params.delete("budget");
    } else {
      params.set("budget", to);
    }
    const query = params.toString();
    router.replace(query === "" ? pathname : `${pathname}?${query}`, { scroll: false });
  };

  const retry = () => {
    if (guestSession.failed) {
      guestSession.retry();
    }
    if (catalog.isError) {
      void catalog.refetch();
    }
    if (pantry.isError) {
      void pantry.refetch();
    }
  };

  const body = failed ? (
    <EmptyState
      title={tCommon("somethingWentWrong")}
      description={t("loadError")}
      action={<Button onClick={retry}>{tCommon("retry")}</Button>}
    />
  ) : !ready || session === null || kit === null ? (
    // AC-13: never paint a kit for the wrong mode.
    <div className="flex justify-center py-six">
      <Spinner label={t("loading")} />
    </div>
  ) : (
    // Keyed so a mode or locale switch resets expanded rows and pending states.
    <StarterKitBody
      key={`${locale}:${mode}`}
      kit={kit}
      size={size}
      mode={mode}
      budget={budget}
      onSizeChange={setSize}
      onBudgetChange={setBudget}
    />
  );

  return (
    <div className="flex flex-col gap-four p-six">
      <BackButton fallbackHref="/pantry" />
      <div className="flex flex-col gap-two">
        <Text variant="display" as="h1">
          {mode === "mocktail" ? t("mocktailTitle") : t("title")}
        </Text>
        <Text variant="body" muted>
          {mode === "mocktail" ? t("mocktailIntro") : t("intro")}
        </Text>
        <Link href="/pantry" className="self-start text-body-small text-accent-soft underline">
          {t("pantryLink")}
        </Link>
        {/* Spec 0095 AC-11: bar kit only, and hidden before paint in mocktails mode. */}
        {mode === "bar" && (
          <Link
            href="/best-starter-bottles"
            data-mocktails="hide"
            className="self-start text-body-small text-accent underline"
          >
            {t("seeBestBottles")}
          </Link>
        )}
      </div>
      {body}
    </div>
  );
}

interface StarterKitBodyProps {
  kit: StarterKit;
  size: number;
  mode: StarterKitMode;
  budget: StarterKitBudget;
  onSizeChange: (size: number) => void;
  onBudgetChange: (budget: StarterKitBudget) => void;
}

type Announcement =
  | { readonly kind: "one" }
  | { readonly kind: "all"; readonly count: number }
  | { readonly kind: "budget"; readonly budget: StarterKitBudget };

/** Spec 0106 AC-12: the raise button label per current choice. */
const RAISE_LABEL_KEYS = {
  budget: "raiseToMid",
  mid: "raiseToAny",
} as const satisfies Record<Exclude<StarterKitBudget, "any">, string>;

function StarterKitBody({
  kit,
  size,
  mode,
  budget,
  onSizeChange,
  onBudgetChange,
}: StarterKitBodyProps) {
  const t = useTranslations("starterKit");
  const locale = useLocale();
  const shoppingList = useShoppingList();
  const addItems = useAddStarterKitItems();
  const mocktail = mode === "mocktail";

  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());
  // Spec 0106 AC-11: a choice change clears the expanded rows (adjusted during
  // render, not in an effect); pending states stay keyed by ingredient id.
  const [expandedFor, setExpandedFor] = useState(budget);
  if (expandedFor !== budget) {
    setExpandedFor(budget);
    setExpandedIds(new Set());
  }
  const [pendingIds, setPendingIds] = useState<ReadonlySet<string>>(new Set());
  const [rowErrors, setRowErrors] = useState<ReadonlySet<string>>(new Set());
  const [allPending, setAllPending] = useState(false);
  const [allError, setAllError] = useState(false);
  const [announcement, setAnnouncement] = useState<Announcement | null>(null);
  const inFlight = useRef<ReadonlySet<string>>(new Set());
  const allInFlight = useRef(false);

  // AC-17: focus moves to the size number when the pressed button becomes disabled.
  const sizeRef = useRef<HTMLSpanElement>(null);
  const lastPressed = useRef<"fewer" | "more" | null>(null);
  useEffect(() => {
    const atEdge =
      (lastPressed.current === "fewer" && size <= STARTER_KIT_MIN_SIZE) ||
      (lastPressed.current === "more" && size >= STARTER_KIT_MAX_SIZE);
    if (atEdge) {
      sizeRef.current?.focus();
    }
    lastPressed.current = null;
  }, [size]);

  // Spec 0106 AC-17: the raise button can vanish once the looser kit fills the
  // list, so focus moves to the newly checked choice instead of the page body.
  const choiceRef = useRef<HTMLFieldSetElement>(null);
  const raised = useRef(false);
  useEffect(() => {
    if (raised.current) {
      choiceRef.current?.querySelector<HTMLInputElement>("input:checked")?.focus();
    }
    raised.current = false;
  }, [budget]);

  // AC-12: nothing left to plan.
  if (kit.complete) {
    return (
      <EmptyState
        title={
          kit.totalCount === 0 ? t("noDrinks") : mocktail ? t("completeMocktail") : t("completeBar")
        }
      />
    );
  }

  const rows = kit.rows.slice(0, size);
  // AC-11: while the list loads every add is disabled; if it fails, rows show "Add".
  const listLoading = shoppingList.isPending && !shoppingList.isError;
  const onList = new Set((shoppingList.data ?? []).map((item) => item.ingredientId));
  const notOnList = rows.filter((row) => !onList.has(row.ingredientId));

  const addOne = async (row: StarterKitRow) => {
    // A double tap sends one request: the ref catches a click before the disabled render.
    if (inFlight.current.has(row.ingredientId)) {
      return;
    }
    inFlight.current = withId(inFlight.current, row.ingredientId);
    setPendingIds((current) => withId(current, row.ingredientId));
    setRowErrors((current) => withoutId(current, row.ingredientId));
    setAnnouncement(null);
    // Captured at tap time (AC-14).
    const event = buildStarterKitAddedToListEvent({
      scope: "one",
      ingredient_id: row.ingredientId,
      rank: row.rank,
      count: 1,
      mode,
      budget,
      platform: PLATFORM,
    });
    try {
      await addItems.mutateAsync([row.ingredientId]);
      track(event.name, event.properties);
      setAnnouncement({ kind: "one" });
    } catch {
      setRowErrors((current) => withId(current, row.ingredientId));
    } finally {
      inFlight.current = withoutId(inFlight.current, row.ingredientId);
      setPendingIds((current) => withoutId(current, row.ingredientId));
    }
  };

  const addAll = async () => {
    if (allInFlight.current) {
      return;
    }
    const ids = notOnList.map((row) => row.ingredientId);
    if (ids.length === 0) {
      return;
    }
    allInFlight.current = true;
    setAllPending(true);
    setAllError(false);
    setAnnouncement(null);
    const event = buildStarterKitAddedToListEvent({
      scope: "all",
      ingredient_id: null,
      rank: null,
      count: ids.length,
      mode,
      budget,
      platform: PLATFORM,
    });
    try {
      await addItems.mutateAsync(ids);
      track(event.name, event.properties);
      setAnnouncement({ kind: "all", count: ids.length });
    } catch {
      setAllError(true);
    } finally {
      allInFlight.current = false;
      setAllPending(false);
    }
  };

  const toggleExpanded = (ingredientId: string) =>
    setExpandedIds((current) =>
      current.has(ingredientId) ? withoutId(current, ingredientId) : withId(current, ingredientId),
    );

  // Spec 0106 AC-17: a press of the choice or the raise button is announced.
  const chooseBudget = (to: StarterKitBudget, source: "control" | "raise") => {
    if (to === budget) {
      return;
    }
    raised.current = source === "raise";
    // Spec 0106 AC-15: presses only; a hand edited URL never reaches here.
    const event = buildStarterKitBudgetChangedEvent({
      from_budget: budget,
      to_budget: to,
      source,
      platform: PLATFORM,
    });
    track(event.name, event.properties);
    setAnnouncement({ kind: "budget", budget: to });
    onBudgetChange(to);
  };

  const raiseTo = raiseBudget(budget);
  const bands = formatPriceTierBands(locale);
  // AC-12: the list ended before the chosen size, and why.
  const endedEarly = rows.length < size ? kit.stoppedBy : null;

  const pressSize = (direction: "fewer" | "more") => {
    lastPressed.current = direction;
    onSizeChange(size + (direction === "more" ? 1 : -1));
  };

  return (
    <section className="flex flex-col gap-four" aria-labelledby="starter-kit-list-heading">
      <Text variant="subheading" as="p">
        {mocktail
          ? t("mocktailBaseline", { count: kit.baselineCount })
          : t("baseline", { count: kit.baselineCount })}
      </Text>

      <div className="flex flex-wrap items-center justify-between gap-three">
        <div className="flex items-center gap-two">
          <Text variant="label" id="starter-kit-size-label">
            {mocktail ? t("sizeLabelItems") : t("sizeLabel")}
          </Text>
          <Button
            variant="secondary"
            aria-label={mocktail ? t("fewerItems") : t("fewer")}
            disabled={size <= STARTER_KIT_MIN_SIZE}
            onClick={() => pressSize("fewer")}
          >
            −
          </Button>
          <span
            ref={sizeRef}
            tabIndex={-1}
            role="status"
            aria-live="polite"
            aria-describedby="starter-kit-size-label"
            className="min-w-[2ch] text-center text-subheading font-display"
          >
            <span aria-hidden="true">{size}</span>
            <span className="sr-only">
              {mocktail ? t("sizeValueItems", { count: size }) : t("sizeValue", { count: size })}
            </span>
          </span>
          <Button
            variant="secondary"
            aria-label={mocktail ? t("moreItems") : t("more")}
            disabled={size >= STARTER_KIT_MAX_SIZE}
            onClick={() => pressSize("more")}
          >
            +
          </Button>
        </div>
        {/* Spec 0106 AC-12: no Add all when a cap leaves no rows. */}
        {rows.length > 0 && (
          <div className="flex flex-col items-end gap-one">
            <Button disabled={allPending || listLoading || notOnList.length === 0} onClick={addAll}>
              {t("addAll")}
            </Button>
            {allError && (
              <Text variant="bodySmall" className="text-danger" role="alert">
                {t("addAllFailed")}
              </Text>
            )}
          </div>
        )}
      </div>

      {/* Spec 0106 AC-6: the price range choice, bar kit only, with the size control. */}
      {!mocktail && (
        <fieldset ref={choiceRef} className="flex flex-col gap-two">
          <legend className="mb-one">
            <Text variant="label" as="span">
              {t("budgetLabel")}
            </Text>
          </legend>
          <div className="flex flex-wrap gap-three">
            {STARTER_KIT_BUDGETS.map((option) => (
              <label key={option} className="flex items-center gap-one text-body">
                <input
                  type="radio"
                  name="starter-kit-budget"
                  value={option}
                  checked={budget === option}
                  onChange={() => chooseBudget(option, "control")}
                  className="accent-accent"
                />
                {t(BUDGET_LABEL_KEYS[option])}
              </label>
            ))}
          </div>
          {/* AC-8: the amounts come from PRICE_TIER_BANDS_USD, never the message. */}
          <Text variant="bodySmall" muted>
            {t("budgetNote", bands)}
          </Text>
        </fieldset>
      )}

      <Text variant="heading" as="h2" id="starter-kit-list-heading" className="sr-only">
        {mocktail ? t("mocktailTitle") : t("title")}
      </Text>
      {rows.length > 0 && (
        <ol className="flex flex-col gap-one">
          {rows.map((row) => {
            const pending = pendingIds.has(row.ingredientId) || allPending;
            const expanded = expandedIds.has(row.ingredientId);
            const drinksId = `starter-kit-drinks-${row.ingredientId}`;
            const { shown, remaining } = splitStarterKitPreview(row);
            const isOnList = onList.has(row.ingredientId);

            return (
              <li
                key={row.ingredientId}
                className="flex flex-col gap-two rounded-medium border border-border bg-surface px-three py-two"
              >
                <div className="flex flex-wrap items-center justify-between gap-two">
                  <div className="flex min-w-0 items-start gap-three">
                    <Text
                      variant="subheading"
                      as="span"
                      aria-hidden="true"
                      className="text-accent-soft"
                    >
                      {row.rank}
                    </Text>
                    <div className="flex min-w-0 flex-col">
                      <Text variant="body">{row.name}</Text>
                      {/* Spec 0106 AC-7: the tier as a word, under any choice; none when unset. */}
                      {!mocktail && row.priceTier !== null && (
                        <Text variant="bodySmall" className="text-accent-soft">
                          {t(TIER_LABEL_KEYS[row.priceTier])}
                        </Text>
                      )}
                      <Text variant="bodySmall" muted>
                        {t("added", { count: row.addedCount })}
                        {" · "}
                        {t("runningTotal", { count: row.runningTotal })}
                      </Text>
                      {row.closerCount !== null && (
                        <Text variant="bodySmall" muted>
                          {t("closer", { count: row.closerCount })}
                        </Text>
                      )}
                    </div>
                  </div>
                  <div className="flex flex-wrap items-center gap-two">
                    {row.addedCount > 0 && (
                      <Button
                        variant="secondary"
                        aria-expanded={expanded}
                        aria-controls={drinksId}
                        onClick={() => toggleExpanded(row.ingredientId)}
                      >
                        {expanded ? t("hideDrinks") : t("showDrinks")}
                      </Button>
                    )}
                    <Button
                      variant="secondary"
                      disabled={pending || listLoading || isOnList}
                      onClick={() => addOne(row)}
                    >
                      {isOnList ? t("onList") : t("addToList")}
                    </Button>
                  </div>
                </div>

                {expanded && (
                  <div id={drinksId} className="flex flex-col gap-one pl-six">
                    <ul className="flex flex-col gap-one">
                      {shown.map((recipe) => (
                        <li key={recipe.id}>
                          <Link
                            href={`/recipes/${buildRecipeSlugPath(recipe.id, recipe.name, recipe.baseName)}`}
                            className="text-body-small text-accent-soft underline"
                          >
                            {recipe.name}
                          </Link>
                        </li>
                      ))}
                    </ul>
                    {remaining > 0 && (
                      <Text variant="bodySmall" muted>
                        {t("moreDrinks", { count: remaining })}
                      </Text>
                    )}
                  </div>
                )}

                {rowErrors.has(row.ingredientId) && (
                  <Text variant="bodySmall" className="text-danger" role="alert">
                    {t("addFailed")}
                  </Text>
                )}
              </li>
            );
          })}
        </ol>
      )}

      {endedEarly === "allCovered" && (
        <Text variant="bodySmall" muted>
          {t("everyDrinkCovered")}
        </Text>
      )}

      {/* Spec 0106 AC-12: the cap ran out of drinks; offer one step looser. */}
      {endedEarly === "budget" && !mocktail && (
        <div className="flex flex-col items-start gap-two">
          <Text variant="bodySmall" muted>
            {t("budgetStopped")}
          </Text>
          {raiseTo !== null && budget !== "any" && (
            <Button variant="secondary" onClick={() => chooseBudget(raiseTo, "raise")}>
              {t(RAISE_LABEL_KEYS[budget])}
            </Button>
          )}
        </div>
      )}

      {/* AC-17: a successful add or Add all is announced politely. */}
      <Text variant="bodySmall" role="status" className="sr-only">
        {announcement === null
          ? ""
          : announcement.kind === "one"
            ? t("addedOne")
            : announcement.kind === "all"
              ? t("addedAll", { count: announcement.count })
              : t("kitUpdated", { range: t(BUDGET_LABEL_KEYS[announcement.budget]) })}
      </Text>
    </section>
  );
}
