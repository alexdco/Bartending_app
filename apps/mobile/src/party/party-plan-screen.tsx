import { useMemo, useRef, useState, type ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  PARTY_PLAN_LIMITS,
  canSendPlan,
  formatNumber,
  mergePartyList,
  parsePartyDateInput,
  parsePlanInteger,
  partyPlanErrorReason,
  planDrinkBatches,
  reconcileTicks,
  toSendItems,
  validatePlanName,
  type PartyPlan,
} from "@bartendingapp/shared";

import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";
import { usePantry } from "@/pantry/use-pantry";
import { goToTab } from "@/navigation/go-to-tab";
import { PartyDrinkCard } from "./party-drink-card";
import { PartyMergedList } from "./party-merged-list";
import { PartyPlanSharing } from "./party-plan-sharing";
import { confirmPlanDelete, UnitChips } from "./party-plans-screen";
import { PartyRecipeSearch } from "./party-recipe-search";
import { useAutosaveField } from "./use-autosave-field";
import {
  useDeletePartyPlan,
  usePartyDrinkDetails,
  usePartyPlan,
  useSendPartyList,
  useUpdatePartyPlan,
} from "./use-party-plans";

// One party plan (spec 0072 AC-1 to AC-14): the header saves itself, each
// drink shows its batch, and the merged list sends ticked lines to the
// shopping list. Every derived value comes from partyPlan.ts at render time.
// Mobile has no print path (Consequences).

const L = PARTY_PLAN_LIMITS;
const SCROLL_MARGIN = 16;

const sameTicks = (a: ReadonlyMap<string, boolean>, b: ReadonlyMap<string, boolean>) =>
  a.size === b.size && [...a].every(([id, ticked]) => b.get(id) === ticked);

export function PartyPlanScreen({ id }: { id: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const plan = usePartyPlan(id);

  const frame = (children: ReactNode) => (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <BackButton />
      <View style={styles.centered}>{children}</View>
    </SafeAreaView>
  );

  if (plan.error) {
    return frame(
      <EmptyState
        title={t("common.somethingWentWrong")}
        description={t("party.planLoadError")}
        action={<Button onPress={() => plan.refetch()}>{t("common.retry")}</Button>}
      />,
    );
  }
  if (plan.isPending) {
    return frame(<Spinner label={t("party.loadingPlan")} />);
  }
  if (plan.data === null) {
    return frame(
      <EmptyState
        title={t("party.notFoundTitle")}
        description={t("party.notFoundDescription")}
        action={<Button onPress={() => router.replace("/party")}>{t("party.backToPlans")}</Button>}
      />,
    );
  }
  return <PlanSheetView plan={plan.data} />;
}

function PlanSheetView({ plan }: { plan: PartyPlan }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const router = useRouter();
  const { mocktailsOnly } = useMocktailsQuery();
  const details = usePartyDrinkDetails(plan.drinks.map((drink) => drink.recipeId));
  const pantry = usePantry();
  const sendList = useSendPartyList(plan.id);
  const deletePlan = useDeletePartyPlan();

  // AC-3: "In plan" scrolls to the drink's card.
  const scrollRef = useRef<ScrollView>(null);
  // Layout y values are relative to the parent, so the offsets add up.
  const sectionTop = useRef(0);
  const drinksTop = useRef(0);
  const cardTops = useRef(new Map<string, number>());
  const showDrink = (recipeId: string) => {
    const top = cardTops.current.get(recipeId);
    if (top !== undefined) {
      scrollRef.current?.scrollTo({
        y: Math.max(0, sectionTop.current + drinksTop.current + top - SCROLL_MARGIN),
        animated: true,
      });
    }
  };

  const sheet = planDrinkBatches({
    guestCount: plan.guestCount,
    drinksPerGuest: plan.drinksPerGuest,
    unit: plan.unit,
    drinks: plan.drinks.map((drink) => ({ ...drink, detail: details.get(drink.recipeId) })),
    mocktailsOnly,
    locale,
  });
  const lines = mergePartyList(sheet.drinks);
  const stillLoading = sheet.drinks.some((drink) => drink.state === "loading");

  // AC-9: the pantry decides each new line's starting tick, so lines wait
  // for it; a pantry that fails to load tags nothing.
  const pantryReady = pantry.isSuccess || pantry.isError;
  const pantryIds = useMemo(
    () => new Set((pantry.data ?? []).map((item) => item.ingredientId)),
    [pantry.data],
  );
  const [ticks, setTicks] = useState<ReadonlyMap<string, boolean>>(() => new Map());
  if (pantryReady) {
    const next = reconcileTicks(ticks, lines, pantryIds);
    if (!sameTicks(next, ticks)) {
      setTicks(next);
    }
  }

  const items = toSendItems(lines, ticks, plan.unit);
  const sendBlocked = !canSendPlan(sheet);
  const canSend = pantryReady && !stillLoading && !sendBlocked && items.length > 0;
  const [sentCount, setSentCount] = useState<number | null>(null);

  const send = () => {
    setSentCount(null);
    sendList.mutate(items, { onSuccess: (count) => setSentCount(count) });
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView
        ref={scrollRef}
        contentContainerStyle={styles.content}
        keyboardShouldPersistTaps="handled"
      >
        <BackButton />
        <Text variant="display" accessibilityRole="header">
          {plan.name}
        </Text>
        <Button
          variant="secondary"
          disabled={deletePlan.isPending}
          onPress={() =>
            confirmPlanDelete(t, plan.name, () =>
              deletePlan.mutate(plan.id, { onSuccess: () => router.replace("/party") }),
            )
          }
        >
          {t("party.deletePlan")}
        </Button>
        {deletePlan.isError && (
          <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
            {t("party.deleteFailed")}
          </Text>
        )}
        <PlanHeaderFields plan={plan} />
        <Text variant="label" accessibilityLiveRegion="polite">
          {t("party.plannedTotal", {
            planned: formatNumber(sheet.plannedTotal, locale, 0),
            actual: formatNumber(sheet.actualTotal, locale, 0),
          })}
        </Text>
        {/* Spec 0089 AC-1: an older cached plan has no field and reads as off. */}
        <PartyPlanSharing planId={plan.id} name={plan.name} shareToken={plan.shareToken ?? null} />

        <View
          style={styles.section}
          onLayout={(event) => {
            sectionTop.current = event.nativeEvent.layout.y;
          }}
        >
          <Text variant="heading" accessibilityRole="header">
            {t("party.drinksHeading")}
          </Text>
          <PartyRecipeSearch
            planId={plan.id}
            recipeIds={plan.drinks.map((drink) => drink.recipeId)}
            onShowDrink={showDrink}
          />
          {sheet.drinks.length === 0 ? (
            <Text variant="body" muted>
              {t("party.noDrinks")}
            </Text>
          ) : (
            <View
              style={styles.section}
              onLayout={(event) => {
                drinksTop.current = event.nativeEvent.layout.y;
              }}
            >
              {sheet.drinks.map((drink) => (
                <PartyDrinkCard
                  key={drink.recipeId}
                  planId={plan.id}
                  drink={drink}
                  mocktailsOnly={mocktailsOnly}
                  onLayout={(event) => {
                    cardTops.current.set(drink.recipeId, event.nativeEvent.layout.y);
                  }}
                />
              ))}
            </View>
          )}
        </View>

        {sheet.drinks.length > 0 && (
          <View style={styles.section}>
            <Text variant="heading" accessibilityRole="header">
              {t("party.listHeading")}
            </Text>
            {!pantryReady || stillLoading ? (
              <View style={styles.spinnerRow}>
                <Spinner label={t("party.loadingList")} />
              </View>
            ) : lines.length === 0 ? (
              <Text variant="body" muted>
                {t("party.listEmpty")}
              </Text>
            ) : (
              <PartyMergedList
                lines={lines}
                unit={plan.unit}
                ticks={ticks}
                pantryIds={pantryIds}
                onToggle={(ingredientId, ticked) =>
                  setTicks((current) => new Map(current).set(ingredientId, ticked))
                }
              />
            )}
            <Button disabled={!canSend || sendList.isPending} onPress={send}>
              {t("party.send")}
            </Button>
            {sendBlocked && (
              <Text variant="bodySmall" muted accessibilityLiveRegion="polite">
                {t("party.sendBlocked")}
              </Text>
            )}
            {sendList.isError && (
              <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
                {partyPlanErrorReason(sendList.error) === "not_found"
                  ? t("party.notFoundDescription")
                  : t("party.sendFailed")}
              </Text>
            )}
            {sentCount !== null && !sendList.isError && (
              <View style={styles.sent}>
                <Text variant="bodySmall" accessibilityLiveRegion="polite">
                  {t("party.sent", {
                    count: sentCount,
                    value: formatNumber(sentCount, locale, 0),
                  })}
                </Text>
                <Button
                  variant="secondary"
                  onPress={() => goToTab({ pathname: "/my-bar", params: { section: "shopping" } })}
                >
                  {t("nav.shoppingList")}
                </Button>
              </View>
            )}
          </View>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function PlanHeaderFields({ plan }: { plan: PartyPlan }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const update = useUpdatePartyPlan(plan.id);

  const name = useAutosaveField<string>({
    value: plan.name,
    format: (value) => value,
    parse: validatePlanName,
    save: (value) => update.mutate({ name: value }),
  });
  // "" stands for no date, so the field's own null can keep meaning invalid.
  const date = useAutosaveField<string>({
    value: plan.partyDate ?? "",
    format: (value) => value,
    parse: (input) => {
      const parsed = parsePartyDateInput(input);
      return parsed === "invalid" ? null : (parsed ?? "");
    },
    save: (value) => update.mutate({ partyDate: value === "" ? null : value }),
  });
  const guests = useAutosaveField<number>({
    value: plan.guestCount,
    format: String,
    parse: (input) => parsePlanInteger(input, L.guestCountMin, L.guestCountMax),
    save: (value) => update.mutate({ guestCount: value }),
  });
  const perGuest = useAutosaveField<number>({
    value: plan.drinksPerGuest,
    format: String,
    parse: (input) => parsePlanInteger(input, L.drinksPerGuestMin, L.drinksPerGuestMax),
    save: (value) => update.mutate({ drinksPerGuest: value }),
  });

  return (
    <View style={styles.section}>
      <Input
        label={t("party.nameLabel")}
        value={name.input}
        maxLength={L.nameMaxLength}
        onChangeText={name.onChange}
        onBlur={name.onBlur}
        error={name.invalid ? t("party.nameError") : undefined}
      />
      <Input
        label={t("party.dateLabel")}
        value={date.input}
        onChangeText={date.onChange}
        onBlur={date.onBlur}
        placeholder={t("party.dateHint")}
        keyboardType="numbers-and-punctuation"
        autoCorrect={false}
        error={date.invalid ? t("party.dateError") : undefined}
      />
      <Input
        label={t("party.guestsLabel")}
        keyboardType="number-pad"
        value={guests.input}
        onChangeText={guests.onChange}
        onBlur={guests.onBlur}
        error={guests.invalid ? t("party.guestsError") : undefined}
      />
      <Input
        label={t("party.perGuestLabel")}
        keyboardType="number-pad"
        value={perGuest.input}
        onChangeText={perGuest.onChange}
        onBlur={perGuest.onBlur}
        error={perGuest.invalid ? t("party.perGuestError") : undefined}
      />
      <UnitChips
        unit={plan.unit}
        onChange={(candidate) => {
          if (candidate !== plan.unit) update.mutate({ unit: candidate });
        }}
      />
      {update.isError && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {t("party.saveFailed")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    gap: Spacing.four,
    padding: Spacing.four,
  },
  section: {
    gap: Spacing.three,
  },
  centered: {
    flex: 1,
    alignItems: "center",
    justifyContent: "center",
  },
  spinnerRow: {
    alignItems: "center",
    paddingVertical: Spacing.four,
  },
  sent: {
    gap: Spacing.two,
    alignItems: "flex-start",
  },
});
