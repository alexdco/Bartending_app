import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { Alert, FlatList, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  BATCH_UNITS,
  PARTY_PLAN_LIMITS,
  batchUnitLabel,
  formatNumber,
  formatPartyDate,
  parsePartyDateInput,
  parsePlanInteger,
  partyPlanErrorReason,
  validatePlanName,
  type BatchUnit,
  type PartyPlanSummary,
} from "@bartendingapp/shared";

import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useCreatePartyPlan, useDeletePartyPlan, usePartyPlans } from "./use-party-plans";

// Spec 0072 AC-1 and AC-2: the Party plans screen lists the user's plans and
// creates new ones; AC-16 names the 50 plan limit inline. Opened from the
// shopping list screen's header.

const L = PARTY_PLAN_LIMITS;

/** "Delete this plan?" with a destructive confirm (AC-2). */
export function confirmPlanDelete(
  t: (key: string, options?: Record<string, string>) => string,
  name: string,
  onConfirm: () => void,
) {
  Alert.alert(t("party.deletePlan"), t("party.confirmDelete", { name }), [
    { text: t("common.cancel"), style: "cancel" },
    { text: t("party.delete"), style: "destructive", onPress: onConfirm },
  ]);
}

export function PartyPlansScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const router = useRouter();
  const plans = usePartyPlans();
  const deletePlan = useDeletePartyPlan();
  const [creating, setCreating] = useState(false);

  const atLimit = (plans.data ?? []).length >= L.maxPlans;
  const limitText = t("party.planLimit", { max: formatNumber(L.maxPlans, locale, 0) });

  const planMeta = (plan: PartyPlanSummary) =>
    [
      plan.partyDate === null ? null : formatPartyDate(plan.partyDate, locale),
      plan.recipeIds.length === 0
        ? t("party.drinkCountZero")
        : t("party.drinkCount", {
            count: plan.recipeIds.length,
            value: formatNumber(plan.recipeIds.length, locale, 0),
          }),
    ]
      .filter((part): part is string => part !== null)
      .join(" · ");

  const header = (
    <View style={styles.header}>
      <BackButton />
      <Text variant="display" accessibilityRole="header">
        {t("party.title")}
      </Text>
      <Text variant="body" muted>
        {t("party.intro")}
      </Text>
      {creating ? (
        <NewPlanForm onCancel={() => setCreating(false)} />
      ) : plans.isSuccess && plans.data.length > 0 ? (
        <View style={styles.group}>
          <Button disabled={atLimit} onPress={() => setCreating(true)}>
            {t("party.newPlan")}
          </Button>
          {atLimit && (
            <Text variant="bodySmall" muted accessibilityLiveRegion="polite">
              {limitText}
            </Text>
          )}
        </View>
      ) : null}
      {deletePlan.isError && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {t("party.deleteFailed")}
        </Text>
      )}
    </View>
  );

  if (plans.error) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={styles.list}>
          {header}
          <EmptyState
            title={t("common.somethingWentWrong")}
            description={t("party.loadError")}
            action={<Button onPress={() => plans.refetch()}>{t("common.retry")}</Button>}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (plans.isPending) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={styles.list}>
          {header}
          <View style={styles.centered}>
            <Spinner label={t("party.loading")} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <FlatList
        data={plans.data}
        keyExtractor={(plan) => plan.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        renderItem={({ item: plan }) => (
          <View style={[styles.row, { borderColor: theme.border, backgroundColor: theme.surface }]}>
            <Pressable
              accessibilityRole="link"
              style={styles.rowText}
              onPress={() => router.push({ pathname: "/party/[id]", params: { id: plan.id } })}
            >
              <Text variant="body" numberOfLines={1}>
                {plan.name}
              </Text>
              <Text variant="bodySmall" muted>
                {planMeta(plan)}
              </Text>
            </Pressable>
            <Button
              variant="secondary"
              onPress={() => confirmPlanDelete(t, plan.name, () => deletePlan.mutate(plan.id))}
            >
              {t("party.delete")}
            </Button>
          </View>
        )}
        ListEmptyComponent={
          creating ? null : (
            <EmptyState
              title={t("party.emptyTitle")}
              description={t("party.emptyDescription")}
              action={<Button onPress={() => setCreating(true)}>{t("party.newPlan")}</Button>}
            />
          )
        }
      />
    </SafeAreaView>
  );
}

function NewPlanForm({ onCancel }: { onCancel: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const router = useRouter();
  const createPlan = useCreatePartyPlan();

  const [name, setName] = useState("");
  const [partyDate, setPartyDate] = useState("");
  const [guests, setGuests] = useState(String(L.guestCountDefault));
  const [perGuest, setPerGuest] = useState(String(L.drinksPerGuestDefault));
  const [unit, setUnit] = useState<BatchUnit>("oz");
  const [submitted, setSubmitted] = useState(false);

  const validName = validatePlanName(name);
  const date = parsePartyDateInput(partyDate);
  const guestCount = parsePlanInteger(guests, L.guestCountMin, L.guestCountMax);
  const drinksPerGuest = parsePlanInteger(perGuest, L.drinksPerGuestMin, L.drinksPerGuestMax);

  const submit = () => {
    setSubmitted(true);
    if (
      validName === null ||
      date === "invalid" ||
      guestCount === null ||
      drinksPerGuest === null
    ) {
      return;
    }
    createPlan.mutate(
      { name: validName, partyDate: date, guestCount, drinksPerGuest, unit },
      {
        onSuccess: (created) =>
          router.push({ pathname: "/party/[id]", params: { id: created.id } }),
      },
    );
  };

  const reason = createPlan.isError ? partyPlanErrorReason(createPlan.error) : null;

  return (
    <Card style={styles.form}>
      <Text variant="heading">{t("party.newPlan")}</Text>
      <Input
        label={t("party.nameLabel")}
        value={name}
        maxLength={L.nameMaxLength}
        onChangeText={setName}
        placeholder={t("party.namePlaceholder")}
        error={(submitted || name !== "") && validName === null ? t("party.nameError") : undefined}
      />
      <Input
        label={t("party.dateLabel")}
        value={partyDate}
        onChangeText={setPartyDate}
        placeholder={t("party.dateHint")}
        keyboardType="numbers-and-punctuation"
        autoCorrect={false}
        error={
          date === "invalid" && (submitted || partyDate.length >= 10)
            ? t("party.dateError")
            : undefined
        }
      />
      <Input
        label={t("party.guestsLabel")}
        keyboardType="number-pad"
        value={guests}
        onChangeText={setGuests}
        error={guestCount === null ? t("party.guestsError") : undefined}
      />
      <Input
        label={t("party.perGuestLabel")}
        keyboardType="number-pad"
        value={perGuest}
        onChangeText={setPerGuest}
        error={drinksPerGuest === null ? t("party.perGuestError") : undefined}
      />
      <UnitChips unit={unit} onChange={setUnit} />
      {reason !== null && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {reason === "plan_limit"
            ? t("party.planLimit", { max: formatNumber(L.maxPlans, locale, 0) })
            : t("party.createFailed")}
        </Text>
      )}
      <View style={styles.actions}>
        <Button disabled={createPlan.isPending} onPress={submit}>
          {t("party.create")}
        </Button>
        <Button variant="secondary" onPress={onCancel}>
          {t("common.cancel")}
        </Button>
      </View>
    </Card>
  );
}

export function UnitChips({
  unit,
  onChange,
}: {
  unit: BatchUnit;
  onChange: (unit: BatchUnit) => void;
}) {
  const { t } = useTranslation();
  const locale = useActiveLocale();
  return (
    <View style={styles.group}>
      <Text variant="label">{t("party.unitLabel")}</Text>
      <View style={styles.chipRow}>
        {BATCH_UNITS.map((candidate) => (
          <Chip
            key={candidate}
            selected={unit === candidate}
            onSelectedChange={() => onChange(candidate)}
          >
            {batchUnitLabel(candidate, locale)}
          </Chip>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    gap: Spacing.three,
    paddingBottom: Spacing.three,
  },
  list: {
    padding: Spacing.four,
    gap: Spacing.two,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radii.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  rowText: {
    flex: 1,
    minHeight: 44,
    justifyContent: "center",
  },
  form: {
    gap: Spacing.three,
  },
  group: {
    gap: Spacing.one,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.one,
  },
  actions: {
    flexDirection: "row",
    gap: Spacing.two,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.six,
  },
});
