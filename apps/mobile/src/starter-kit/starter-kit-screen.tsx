import { useEffect, useMemo, useRef, useState } from "react";
import {
  AccessibilityInfo,
  findNodeHandle,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  buildStarterKit,
  buildStarterKitAddedToListEvent,
  buildStarterKitBudgetChangedEvent,
  buildStarterKitSizeChangedEvent,
  buildStarterKitViewedEvent,
  clampStarterKitSize,
  formatNumber,
  formatPriceTierBands,
  parseStarterKitBudget,
  parseStarterKitSize,
  raiseBudget,
  splitStarterKitPreview,
  STARTER_KIT_MAX_SIZE,
  STARTER_KIT_MIN_SIZE,
  type PriceTier,
  type StarterKit,
  type StarterKitBudget,
  type StarterKitMode,
  type StarterKitRow,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { useSession } from "@/auth/use-session";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";
import { usePantry } from "@/pantry/use-pantry";
import { useShoppingList } from "@/shopping-list/use-shopping-list";
import { goToTab } from "@/navigation/go-to-tab";
import { BUDGET_LABEL_KEYS, BudgetChoice } from "./budget-choice";
import { useAddStarterKitItems } from "./use-add-starter-kit-items";
import { useGuestSessionFailure } from "./use-guest-session-failure";
import { useStarterKitCatalog } from "./use-starter-kit-catalog";

const PLATFORM = "mobile";

const withId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> => new Set([...set, id]);
const withoutId = (set: ReadonlySet<string>, id: string): ReadonlySet<string> =>
  new Set([...set].filter((item) => item !== id));

/** Spec 0107 AC-7: the message key per tier. */
const TIER_LABEL_KEYS = {
  budget: "starterKit.tierBudget",
  mid: "starterKit.tierMid",
  premium: "starterKit.tierPremium",
} as const satisfies Record<PriceTier, string>;

/** Spec 0107 AC-12: the raise button label per current choice. */
const RAISE_LABEL_KEYS = {
  budget: "starterKit.raiseToMid",
  mid: "starterKit.raiseToAny",
} as const satisfies Record<Exclude<StarterKitBudget, "any">, string>;

/** `count` picks the plural form, `value` is the number formatted for the locale. */
function usePlural() {
  const { t } = useTranslation();
  const locale = useActiveLocale();
  return (key: string, count: number) => t(key, { count, value: formatNumber(count, locale, 0) });
}

// Spec 0077: the home bar starter kit, a hidden stack screen (AC-1).
export function StarterKitScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const locale = useActiveLocale();
  const params = useLocalSearchParams<{ size?: string | string[]; budget?: string | string[] }>();
  const size = parseStarterKitSize(params.size);

  const { mocktailsOnly, ready } = useMocktailsQuery();
  const mode: StarterKitMode = mocktailsOnly ? "mocktail" : "bar";
  const mocktail = mode === "mocktail";
  // Spec 0107 AC-6: the mocktail kit ignores the budget param (but keeps it).
  const budget: StarterKitBudget = mocktail ? "any" : parseStarterKitBudget(params.budget);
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
    // Spec 0107 AC-11: the choice recomputes locally; the size never does.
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
    // AC-9: the size route param, not persisted across app restarts.
    router.setParams({ size: String(to) });
  };

  // Spec 0107 AC-6: the budget route param, not persisted; Any price clears it.
  const setBudget = (to: StarterKitBudget) => {
    if (to === budget) {
      return;
    }
    router.setParams({ budget: to === "any" ? undefined : to });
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
      title={t("common.somethingWentWrong")}
      description={t("starterKit.loadError")}
      action={<Button onPress={retry}>{t("common.retry")}</Button>}
    />
  ) : !ready || session === null || kit === null ? (
    // AC-13: never paint a kit for the wrong mode.
    <View style={styles.centered}>
      <Spinner label={t("starterKit.loading")} />
    </View>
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
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton />
        <Text variant="display" accessibilityRole="header">
          {mocktail ? t("starterKit.mocktailTitle") : t("starterKit.title")}
        </Text>
        <Text variant="body" muted>
          {mocktail ? t("starterKit.mocktailIntro") : t("starterKit.intro")}
        </Text>
        <Pressable
          accessibilityRole="link"
          hitSlop={8}
          onPress={() => goToTab({ pathname: "/my-bar", params: { section: "pantry" } })}
        >
          <Text variant="bodySmall" style={{ color: theme.accent }}>
            {t("starterKit.pantryLink")}
          </Text>
        </Pressable>
        {body}
      </ScrollView>
    </SafeAreaView>
  );
}

interface StarterKitBodyProps {
  readonly kit: StarterKit;
  readonly size: number;
  readonly mode: StarterKitMode;
  readonly budget: StarterKitBudget;
  readonly onSizeChange: (size: number) => void;
  readonly onBudgetChange: (budget: StarterKitBudget) => void;
}

function StarterKitBody({
  kit,
  size,
  mode,
  budget,
  onSizeChange,
  onBudgetChange,
}: StarterKitBodyProps) {
  const { t } = useTranslation();
  const plural = usePlural();
  const theme = useTheme();
  const router = useRouter();
  const locale = useActiveLocale();
  const shoppingList = useShoppingList();
  const addItems = useAddStarterKitItems();
  const mocktail = mode === "mocktail";

  const [expandedIds, setExpandedIds] = useState<ReadonlySet<string>>(new Set());
  // Spec 0107 AC-11: a choice change clears the expanded rows (adjusted during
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
  const inFlight = useRef<ReadonlySet<string>>(new Set());
  const allInFlight = useRef(false);

  const sizeText = mocktail
    ? plural("starterKit.sizeValueItems", size)
    : plural("starterKit.sizeValue", size);

  // AC-17: announce the size, and move focus to it when the pressed button
  // becomes disabled.
  const sizeRef = useRef<View>(null);
  const lastPressed = useRef<"fewer" | "more" | null>(null);
  useEffect(() => {
    if (lastPressed.current === null) {
      return;
    }
    const atEdge =
      (lastPressed.current === "fewer" && size <= STARTER_KIT_MIN_SIZE) ||
      (lastPressed.current === "more" && size >= STARTER_KIT_MAX_SIZE);
    const node = findNodeHandle(sizeRef.current);
    if (atEdge && node !== null) {
      AccessibilityInfo.setAccessibilityFocus(node);
    }
    AccessibilityInfo.announceForAccessibility(sizeText);
    lastPressed.current = null;
  }, [size, sizeText]);

  // Spec 0107 AC-17: the raise button can vanish once the looser kit fills the
  // list, so focus moves to the newly checked choice.
  const radioRefs = useRef<Partial<Record<StarterKitBudget, View | null>>>({});
  const raisedTo = useRef<StarterKitBudget | null>(null);
  useEffect(() => {
    if (raisedTo.current !== budget) {
      return;
    }
    raisedTo.current = null;
    const node = findNodeHandle(radioRefs.current[budget] ?? null);
    if (node !== null) {
      AccessibilityInfo.setAccessibilityFocus(node);
    }
  }, [budget]);

  // AC-12: nothing left to plan.
  if (kit.complete) {
    return (
      <EmptyState
        title={
          kit.totalCount === 0
            ? t("starterKit.noDrinks")
            : mocktail
              ? t("starterKit.completeMocktail")
              : t("starterKit.completeBar")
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
    // A double tap sends one request: the ref catches a press before the disabled render.
    if (inFlight.current.has(row.ingredientId)) {
      return;
    }
    inFlight.current = withId(inFlight.current, row.ingredientId);
    setPendingIds((current) => withId(current, row.ingredientId));
    setRowErrors((current) => withoutId(current, row.ingredientId));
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
      AccessibilityInfo.announceForAccessibility(t("starterKit.addedOne"));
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
      AccessibilityInfo.announceForAccessibility(plural("starterKit.addedAll", ids.length));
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

  // Spec 0107 AC-17: a press of the choice or the raise button is announced.
  const chooseBudget = (to: StarterKitBudget, source: "control" | "raise") => {
    if (to === budget) {
      return;
    }
    raisedTo.current = source === "raise" ? to : null;
    // Spec 0107 AC-15: presses only; a hand edited URL never reaches here.
    const event = buildStarterKitBudgetChangedEvent({
      from_budget: budget,
      to_budget: to,
      source,
      platform: PLATFORM,
    });
    track(event.name, event.properties);
    AccessibilityInfo.announceForAccessibility(
      t("starterKit.kitUpdated", { range: t(BUDGET_LABEL_KEYS[to]) }),
    );
    onBudgetChange(to);
  };

  const raiseTo = raiseBudget(budget);
  // AC-12: the list ended before the chosen size, and why.
  const endedEarly = rows.length < size ? kit.stoppedBy : null;

  const pressSize = (direction: "fewer" | "more") => {
    lastPressed.current = direction;
    onSizeChange(size + (direction === "more" ? 1 : -1));
  };

  const atMin = size <= STARTER_KIT_MIN_SIZE;
  const atMax = size >= STARTER_KIT_MAX_SIZE;
  const addAllDisabled = allPending || listLoading || notOnList.length === 0;

  return (
    <View style={styles.body}>
      <Text variant="subheading">
        {mocktail
          ? plural("starterKit.mocktailBaseline", kit.baselineCount)
          : plural("starterKit.baseline", kit.baselineCount)}
      </Text>

      <View style={styles.sizeRow}>
        <Text variant="label">
          {mocktail ? t("starterKit.sizeLabelItems") : t("starterKit.sizeLabel")}
        </Text>
        <Button
          variant="secondary"
          accessibilityLabel={mocktail ? t("starterKit.fewerItems") : t("starterKit.fewer")}
          disabled={atMin}
          accessibilityState={{ disabled: atMin }}
          onPress={() => pressSize("fewer")}
        >
          −
        </Button>
        <View ref={sizeRef} accessible accessibilityLabel={sizeText}>
          <Text variant="subheading" style={styles.sizeNumber}>
            {formatNumber(size, locale, 0)}
          </Text>
        </View>
        <Button
          variant="secondary"
          accessibilityLabel={mocktail ? t("starterKit.moreItems") : t("starterKit.more")}
          disabled={atMax}
          accessibilityState={{ disabled: atMax }}
          onPress={() => pressSize("more")}
        >
          +
        </Button>
      </View>

      {/* Spec 0107 AC-6, AC-8: the price range choice, bar kit only, with the size control. */}
      {!mocktail && (
        <BudgetChoice
          value={budget}
          onChange={(to) => chooseBudget(to, "control")}
          radioRefs={radioRefs}
          note={t("starterKit.budgetNote", formatPriceTierBands(locale))}
        />
      )}

      {/* Spec 0107 AC-12: no Add all when a cap leaves no rows. */}
      {rows.length > 0 && (
        <Button
          disabled={addAllDisabled}
          accessibilityState={{ disabled: addAllDisabled }}
          onPress={addAll}
        >
          {t("starterKit.addAll")}
        </Button>
      )}
      {allError && (
        <Text variant="bodySmall" accessibilityRole="alert" style={{ color: theme.danger }}>
          {t("starterKit.addAllFailed")}
        </Text>
      )}

      {/* AC-17: a list with one item per bottle, read in order. */}
      {rows.length > 0 && (
        <View accessibilityRole="list" style={styles.list}>
          {rows.map((row) => {
            const pending = pendingIds.has(row.ingredientId) || allPending;
            const expanded = expandedIds.has(row.ingredientId);
            const { shown, remaining } = splitStarterKitPreview(row);
            const isOnList = onList.has(row.ingredientId);
            const addDisabled = pending || listLoading || isOnList;

            return (
              <View
                key={row.ingredientId}
                style={[styles.row, { borderColor: theme.border, backgroundColor: theme.surface }]}
              >
                <View style={styles.rowHeader}>
                  <Text variant="subheading" style={{ color: theme.accent }}>
                    {formatNumber(row.rank, locale, 0)}
                  </Text>
                  <View style={styles.rowText}>
                    <Text variant="body">{row.name}</Text>
                    {/* Spec 0107 AC-7: the tier as a word, under any choice; none when unset.
                        accentSoft, not accent: small text needs 4.5:1 on the dark surface. */}
                    {!mocktail && row.priceTier !== null && (
                      <Text variant="bodySmall" style={{ color: theme.accentSoft }}>
                        {t(TIER_LABEL_KEYS[row.priceTier])}
                      </Text>
                    )}
                    <Text variant="bodySmall" muted>
                      {plural("starterKit.added", row.addedCount)}
                      {" · "}
                      {plural("starterKit.runningTotal", row.runningTotal)}
                    </Text>
                    {row.closerCount !== null && (
                      <Text variant="bodySmall" muted>
                        {plural("starterKit.closer", row.closerCount)}
                      </Text>
                    )}
                  </View>
                </View>

                <View style={styles.actions}>
                  {row.addedCount > 0 && (
                    <Button
                      variant="secondary"
                      accessibilityState={{ expanded }}
                      onPress={() => toggleExpanded(row.ingredientId)}
                    >
                      {expanded ? t("starterKit.hideDrinks") : t("starterKit.showDrinks")}
                    </Button>
                  )}
                  <Button
                    variant="secondary"
                    disabled={addDisabled}
                    accessibilityState={{ disabled: addDisabled }}
                    onPress={() => addOne(row)}
                  >
                    {isOnList ? t("starterKit.onList") : t("starterKit.addToList")}
                  </Button>
                </View>

                {expanded && (
                  <View style={styles.drinks}>
                    {shown.map((recipe) => (
                      <Pressable
                        key={recipe.id}
                        accessibilityRole="link"
                        hitSlop={8}
                        onPress={() =>
                          router.push({ pathname: "/recipe/[id]", params: { id: recipe.id } })
                        }
                      >
                        <Text variant="bodySmall" style={{ color: theme.accent }}>
                          {recipe.name}
                        </Text>
                      </Pressable>
                    ))}
                    {remaining > 0 && (
                      <Text variant="bodySmall" muted>
                        {plural("starterKit.moreDrinks", remaining)}
                      </Text>
                    )}
                  </View>
                )}

                {rowErrors.has(row.ingredientId) && (
                  <Text
                    variant="bodySmall"
                    accessibilityRole="alert"
                    style={{ color: theme.danger }}
                  >
                    {t("starterKit.addFailed")}
                  </Text>
                )}
              </View>
            );
          })}
        </View>
      )}

      {endedEarly === "allCovered" && (
        <Text variant="bodySmall" muted>
          {t("starterKit.everyDrinkCovered")}
        </Text>
      )}

      {/* Spec 0107 AC-12: the cap ran out of drinks; offer one step looser. */}
      {endedEarly === "budget" && !mocktail && (
        <View style={styles.stopped}>
          <Text variant="bodySmall" muted>
            {t("starterKit.budgetStopped")}
          </Text>
          {raiseTo !== null && budget !== "any" && (
            <Button variant="secondary" onPress={() => chooseBudget(raiseTo, "raise")}>
              {t(RAISE_LABEL_KEYS[budget])}
            </Button>
          )}
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    gap: Spacing.three,
    padding: Spacing.four,
  },
  body: {
    gap: Spacing.three,
  },
  sizeRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.two,
  },
  sizeNumber: {
    minWidth: 28,
    textAlign: "center",
  },
  list: {
    gap: Spacing.two,
  },
  row: {
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  rowHeader: {
    flexDirection: "row",
    gap: Spacing.three,
  },
  rowText: {
    flex: 1,
    gap: Spacing.one,
  },
  drinks: {
    gap: Spacing.one,
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  stopped: {
    alignItems: "flex-start",
    gap: Spacing.two,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.four,
  },
});
