import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View, type LayoutChangeEvent } from "react-native";
import {
  DILUTION_LEVELS,
  PARTY_PLAN_LIMITS,
  formatNumber,
  buildPartyDrinkMocktailToggledEvent,
  hasFullMocktailVersion,
  parsePlanInteger,
  validateCustomDilutionPercent,
  type DilutionLevel,
  type PlannedDrink,
} from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { BatchResultLines } from "@/recipes/batch-result-lines";
import { MocktailSwitch } from "@/recipes/mocktail-controls";
import { track } from "@/analytics/posthog-client";
import { useAutosaveField } from "./use-autosave-field";
import { useRemovePartyPlanDrink, useUpdatePartyPlanDrink } from "./use-party-plans";

// One drink in a plan (spec 0072 AC-5 to AC-7, AC-12, AC-13): its servings
// (an even share unless overridden), its saved dilution, and its batch from
// computeBatch. Drinks that do not count show why instead of a batch.
// Spec 0097 AC-12 to AC-14: a drink can be served as its mocktail version
// (the batch then uses its rank 1 swaps, computed in planDrinkBatches); one
// that lost its full mocktail version says so and takes no share. Matches
// web's party-drink-card.tsx.

type ServingsValue = number | "even";

export interface PartyDrinkCardProps {
  planId: string;
  drink: PlannedDrink;
  /** Spec 0097 AC-2: in mocktails only mode (or the adult filter) there is no mocktail switch. */
  mocktailsOnly: boolean;
  /** Reports where the card sits, so the plan screen can scroll to it (AC-3). */
  onLayout?: (event: LayoutChangeEvent) => void;
}

interface FieldProps {
  planId: string;
  drink: PlannedDrink;
}

export function PartyDrinkCard({ planId, drink, mocktailsOnly, onLayout }: PartyDrinkCardProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const locale = useActiveLocale();
  const removeDrink = useRemovePartyPlanDrink(planId);
  // AC-12, AC-14: the switch and "Serve the original" save through the
  // existing update path; a failed save reverts (the optimistic snapshot) and
  // shows the plan error.
  const mocktailUpdate = useUpdatePartyPlanDrink(planId);
  // AC-17: the switch and "Serve the original" both report `card`, once the
  // change is saved.
  const setAsMocktail = (asMocktail: boolean) =>
    mocktailUpdate.mutate(
      { recipeId: drink.recipeId, patch: { asMocktail } },
      {
        onSuccess: () => {
          const event = buildPartyDrinkMocktailToggledEvent({
            recipeId: drink.recipeId,
            enabled: asMocktail,
            source: "card",
            platform: "mobile",
          });
          track(event.name, event.properties);
        },
      },
    );
  const mocktailError = mocktailUpdate.isError ? (
    <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
      {t("party.saveFailed")}
    </Text>
  ) : null;

  const removeButton = (
    <Button
      variant="secondary"
      disabled={removeDrink.isPending}
      onPress={() => removeDrink.mutate(drink.recipeId)}
    >
      {t("common.remove")}
    </Button>
  );
  const removeError = removeDrink.isError ? (
    <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
      {t("party.removeDrinkFailed")}
    </Text>
  ) : null;

  if (drink.state === "loading") {
    return (
      <Card style={styles.centered} onLayout={onLayout}>
        <Spinner label={t("party.loadingDrink")} />
      </Card>
    );
  }

  if (drink.state === "unavailable" || drink.state === "mocktail_hidden" || drink.detail === null) {
    return (
      <Card style={styles.card} onLayout={onLayout}>
        <View style={styles.headerRow}>
          <Text variant="body" style={styles.flexText}>
            {drink.state === "mocktail_hidden"
              ? t("mocktails.unavailableTitle")
              : t("party.drinkUnavailable")}
          </Text>
          {removeButton}
        </View>
        {removeError}
      </Card>
    );
  }

  const detail = drink.detail;
  const recipeLink = (
    <Pressable
      accessibilityRole="link"
      onPress={() =>
        router.push({
          pathname: "/recipe/[id]",
          params: drink.asMocktail ? { id: detail.id, mocktail: "1" } : { id: detail.id },
        })
      }
    >
      <Text variant="heading">{detail.name}</Text>
    </Pressable>
  );

  // Spec 0097 AC-14: never served silently as the alcoholic version.
  if (drink.state === "mocktail_lost") {
    return (
      <Card style={styles.card} onLayout={onLayout}>
        <View style={styles.headerRow}>
          <View style={styles.flexText}>{recipeLink}</View>
          {removeButton}
        </View>
        <Text variant="body" accessibilityLiveRegion="polite">
          {t("party.mocktailLost")}
        </Text>
        <Button
          variant="secondary"
          disabled={mocktailUpdate.isPending}
          onPress={() => setAsMocktail(false)}
        >
          {t("party.serveOriginal")}
        </Button>
        {mocktailError}
        {removeError}
      </Card>
    );
  }

  // AC-12: shown once the detail loaded, when the drink has a full mocktail
  // version or is already on (so it can always be turned off), never under AC-2.
  const showMocktailSwitch = !mocktailsOnly && (drink.asMocktail || hasFullMocktailVersion(detail));

  return (
    <Card style={styles.card} onLayout={onLayout}>
      <View style={styles.headerRow}>
        <View style={styles.flexText}>
          {recipeLink}
          {/* Spec 0097 AC-13, AC-18: real text, the badge string reused. */}
          {drink.asMocktail && (
            <Text variant="bodySmall" style={{ color: theme.accent }}>
              {t("mocktail.mocktailVersion")}
            </Text>
          )}
          {drink.servings !== null && (
            <Text variant="bodySmall" muted>
              {t("party.servingsCount", {
                count: drink.servings,
                value: formatNumber(drink.servings, locale, 0),
              })}
            </Text>
          )}
        </View>
        {removeButton}
      </View>
      {removeError}

      {showMocktailSwitch && (
        <View style={styles.group}>
          <MocktailSwitch
            enabled={drink.asMocktail}
            onChange={setAsMocktail}
            label={t("party.serveAsMocktail")}
            disabled={mocktailUpdate.isPending}
          />
          {mocktailError}
        </View>
      )}
      <ServingsField planId={planId} drink={drink} />
      <DilutionField planId={planId} drink={drink} />

      {drink.state === "zero_servings" && (
        <Text variant="body" accessibilityLiveRegion="polite">
          {t("party.zeroServings")}
        </Text>
      )}
      {drink.state === "over_cap" && (
        <Text variant="body" style={{ color: theme.danger }} accessibilityRole="alert">
          {t("party.overCap")}
        </Text>
      )}
      {drink.batch !== null && <BatchResultLines result={drink.batch} />}
    </Card>
  );
}

function ServingsField({ planId, drink }: FieldProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const updateDrink = useUpdatePartyPlanDrink(planId);

  const field = useAutosaveField<ServingsValue>({
    value: drink.servingsOverride ?? "even",
    format: (value) => (value === "even" ? "" : String(value)),
    parse: (input) =>
      input.trim() === ""
        ? "even"
        : parsePlanInteger(
            input,
            PARTY_PLAN_LIMITS.servingsOverrideMin,
            PARTY_PLAN_LIMITS.servingsOverrideMax,
          ),
    save: (value) =>
      updateDrink.mutate({
        recipeId: drink.recipeId,
        patch: { servingsOverride: value === "even" ? null : value },
      }),
  });

  return (
    <View style={styles.group}>
      <Input
        label={t("party.servingsOverrideLabel")}
        keyboardType="number-pad"
        value={field.input}
        onChangeText={field.onChange}
        onBlur={field.onBlur}
        placeholder={
          drink.evenShare === null ? undefined : formatNumber(drink.evenShare, locale, 0)
        }
        error={
          field.invalid
            ? t("party.servingsOverrideError", {
                max: formatNumber(PARTY_PLAN_LIMITS.servingsOverrideMax, locale, 0),
              })
            : undefined
        }
      />
      <Text variant="bodySmall" muted>
        {drink.servingsOverride === null ? t("party.evenShareHint") : t("party.overrideHint")}
      </Text>
      {updateDrink.isError && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {t("party.saveFailed")}
        </Text>
      )}
    </View>
  );
}

function DilutionField({ planId, drink }: FieldProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const updateDrink = useUpdatePartyPlanDrink(planId);
  // "Custom" is saved only with a valid percent (the column pair is set
  // together), so picking it shows the field before anything is written.
  const [customPicked, setCustomPicked] = useState(false);
  const shownLevel: DilutionLevel = customPicked ? "custom" : drink.dilutionLevel;

  const custom = useAutosaveField<number | null>({
    value: drink.dilutionLevel === "custom" ? drink.customDilutionPercent : null,
    format: (value) => (value === null ? "" : formatNumber(value, locale, 2)),
    parse: (input) => validateCustomDilutionPercent(input),
    save: (value) => {
      if (value === null) return;
      updateDrink.mutate(
        {
          recipeId: drink.recipeId,
          patch: { dilutionLevel: "custom", customDilutionPercent: value },
        },
        { onSuccess: () => setCustomPicked(false) },
      );
    },
  });

  const pick = (level: DilutionLevel) => {
    if (level === "custom") {
      setCustomPicked(true);
      return;
    }
    setCustomPicked(false);
    if (level !== drink.dilutionLevel) {
      updateDrink.mutate({
        recipeId: drink.recipeId,
        patch: { dilutionLevel: level, customDilutionPercent: null },
      });
    }
  };

  const label = (level: DilutionLevel) =>
    level === "none"
      ? t("party.dilutionNone")
      : level === "custom"
        ? t("party.dilutionCustom")
        : t("party.percent", { value: formatNumber(Number(level), locale, 0) });

  return (
    <View style={styles.group}>
      <Text variant="label">{t("party.dilutionLabel")}</Text>
      <View style={styles.chipRow}>
        {DILUTION_LEVELS.map((level) => (
          <Chip key={level} selected={shownLevel === level} onSelectedChange={() => pick(level)}>
            {label(level)}
          </Chip>
        ))}
      </View>
      {shownLevel === "custom" && (
        <Input
          label={t("party.customDilutionLabel")}
          keyboardType="decimal-pad"
          value={custom.input}
          onChangeText={custom.onChange}
          onBlur={custom.onBlur}
          placeholder={t("party.customDilutionPlaceholder")}
          error={custom.invalid && custom.input !== "" ? t("batch.customDilutionError") : undefined}
        />
      )}
      {updateDrink.isError && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {t("party.saveFailed")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  card: {
    gap: Spacing.three,
  },
  centered: {
    alignItems: "center",
  },
  headerRow: {
    flexDirection: "row",
    alignItems: "flex-start",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  flexText: {
    flex: 1,
  },
  group: {
    gap: Spacing.one,
  },
  chipRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.one,
  },
});
