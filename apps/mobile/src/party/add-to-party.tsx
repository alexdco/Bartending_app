import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { Modal, Pressable, ScrollView, StyleSheet, View } from "react-native";
import {
  PARTY_PLAN_LIMITS,
  addToPartyAsMocktail,
  addToPartyOutcome,
  buildPartyDrinkMocktailToggledEvent,
  formatNumber,
  partyPlanErrorReason,
  type AddToPartyOutcome,
  type PartyPlanErrorReason,
} from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { track } from "@/analytics/posthog-client";
import { useMocktail } from "@/recipes/mocktail-context";
import { useAddPartyPlanDrink, useCreatePartyPlan, usePartyPlans } from "./use-party-plans";

// The recipe screen's "Add to party" chooser (spec 0072 AC-4): the user's
// plans, each marked added or full, plus "New plan", which creates a plan
// with the default name and AC-1 defaults and adds this recipe. The recipe
// screen itself is hidden in mocktails only mode when the recipe is not
// mocktail safe (spec 0063), so the chooser only offers what the mode allows
// (AC-12).
//
// Spec 0097 AC-16: with the recipe screen mocktail switch on, it adds the
// mocktail version when the drink has a full one, else the original, and
// says which. It reads both from MocktailProvider, so it renders inside it;
// outside one (no switch) it behaves exactly as before.

const L = PARTY_PLAN_LIMITS;

type Outcome =
  | { kind: "added"; planId: string; result: AddToPartyOutcome }
  | { kind: "error"; reason: PartyPlanErrorReason };

export function AddToParty({ recipeId }: { recipeId: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // Fetched only once the chooser opens, so a recipe view costs nothing.
  const [requested, setRequested] = useState(false);
  const plans = usePartyPlans({ enabled: requested });
  const createPlan = useCreatePartyPlan();
  const addDrink = useAddPartyPlanDrink("recipe_page");
  const busy = createPlan.isPending || addDrink.isPending;
  const mocktail = useMocktail();
  const request = {
    mocktailOn: mocktail?.enabled ?? false,
    fullVersion: mocktail?.fullVersion ?? false,
  };
  const asMocktail = addToPartyAsMocktail(request);

  const addTo = (planId: string) => {
    setOpen(false);
    setOutcome(null);
    addDrink.mutate(
      { planId, recipeId, asMocktail },
      {
        onSuccess: (inserted) => {
          // AC-17: only an insert of the mocktail version sets `as_mocktail`.
          if (inserted && asMocktail) {
            const event = buildPartyDrinkMocktailToggledEvent({
              recipeId,
              enabled: true,
              source: "add_to_party",
              platform: "mobile",
            });
            track(event.name, event.properties);
          }
          setOutcome({ kind: "added", planId, result: addToPartyOutcome(request, inserted) });
        },
        onError: (error) => setOutcome({ kind: "error", reason: partyPlanErrorReason(error) }),
      },
    );
  };

  const addToNewPlan = () => {
    setOpen(false);
    setOutcome(null);
    createPlan.mutate(
      {
        name: t("party.defaultPlanName"),
        partyDate: null,
        guestCount: L.guestCountDefault,
        drinksPerGuest: L.drinksPerGuestDefault,
        unit: "oz",
      },
      {
        onSuccess: (created) => addTo(created.id),
        onError: (error) => setOutcome({ kind: "error", reason: partyPlanErrorReason(error) }),
      },
    );
  };

  const errorText = (reason: PartyPlanErrorReason) =>
    reason === "plan_limit"
      ? t("party.planLimit", { max: formatNumber(L.maxPlans, locale, 0) })
      : reason === "drink_limit"
        ? t("party.planFull", { max: formatNumber(L.maxDrinks, locale, 0) })
        : t("party.addDrinkFailed");

  const atPlanLimit = plans.isSuccess && plans.data.length >= L.maxPlans;

  return (
    <View style={styles.container}>
      <Button
        variant="secondary"
        disabled={busy}
        onPress={() => {
          setRequested(true);
          setOpen(true);
        }}
      >
        {t("party.addToParty")}
      </Button>

      {busy && (
        <Text variant="bodySmall" muted accessibilityLiveRegion="polite">
          {t("party.adding")}
        </Text>
      )}
      {outcome?.kind === "added" && (
        <View style={styles.outcome}>
          <Text variant="bodySmall" accessibilityLiveRegion="polite">
            {outcome.result === "already_in_plan"
              ? t("party.alreadyInPlanMocktail")
              : outcome.result === "added_original"
                ? t("party.addedAsOriginal")
                : t("party.addedToPlan")}
          </Text>
          <Button
            variant="secondary"
            onPress={() => router.push({ pathname: "/party/[id]", params: { id: outcome.planId } })}
          >
            {t("party.openPlan")}
          </Button>
        </View>
      )}
      {outcome?.kind === "error" && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {errorText(outcome.reason)}
        </Text>
      )}

      <Modal visible={open} transparent animationType="fade" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
          <Pressable
            style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => undefined}
          >
            <Text variant="heading" accessibilityRole="header">
              {t("party.addToParty")}
            </Text>
            <ScrollView style={styles.options}>
              {plans.isPending ? (
                <View style={styles.centered}>
                  <Spinner label={t("party.loading")} />
                </View>
              ) : plans.isError ? (
                <Text variant="bodySmall" style={{ color: theme.danger }}>
                  {t("party.loadError")}
                </Text>
              ) : (
                plans.data.map((plan) => {
                  const added = plan.recipeIds.includes(recipeId);
                  const full = !added && plan.recipeIds.length >= L.maxDrinks;
                  // AC-16: a mocktail add may pick a plan that already has
                  // the drink; nothing changes and the message says so.
                  const disabled = (added && !asMocktail) || full;
                  return (
                    <Pressable
                      key={plan.id}
                      accessibilityRole="button"
                      accessibilityState={{ disabled }}
                      disabled={disabled}
                      onPress={() => addTo(plan.id)}
                      style={[styles.option, disabled && styles.disabled]}
                    >
                      <Text variant="label" numberOfLines={1} style={styles.optionName}>
                        {plan.name}
                      </Text>
                      {(added || full) && (
                        <Text variant="bodySmall" muted>
                          {added ? t("party.chooserAdded") : t("party.chooserFull")}
                        </Text>
                      )}
                    </Pressable>
                  );
                })
              )}
            </ScrollView>
            <View style={[styles.divider, { backgroundColor: theme.border }]} />
            <Pressable
              accessibilityRole="button"
              accessibilityState={{ disabled: atPlanLimit }}
              disabled={atPlanLimit}
              onPress={addToNewPlan}
              style={[styles.option, atPlanLimit && styles.disabled]}
            >
              <Text variant="label">{t("party.newPlan")}</Text>
            </Pressable>
            <Button variant="secondary" onPress={() => setOpen(false)}>
              {t("common.cancel")}
            </Button>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.one,
    alignItems: "flex-start",
  },
  outcome: {
    gap: Spacing.one,
    alignItems: "flex-start",
  },
  overlay: {
    flex: 1,
    justifyContent: "center",
    padding: Spacing.four,
    backgroundColor: "rgba(0, 0, 0, 0.4)",
  },
  sheet: {
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Radii.large,
    padding: Spacing.four,
    maxHeight: "80%",
  },
  options: {
    flexGrow: 0,
  },
  option: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.three,
    minHeight: 44,
    paddingVertical: Spacing.two,
  },
  optionName: {
    flexShrink: 1,
  },
  disabled: {
    opacity: 0.5,
  },
  divider: {
    height: 1,
  },
  centered: {
    alignItems: "center",
    paddingVertical: Spacing.two,
  },
});
