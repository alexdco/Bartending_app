"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { DropdownMenu } from "radix-ui";
import {
  PARTY_PLAN_LIMITS,
  addToPartyAsMocktail,
  addToPartyOutcome,
  buildPartyDrinkMocktailToggledEvent,
  formatNumber,
  partyPlanErrorReason,
  type AddToPartyOutcome,
  type Locale,
  type PartyPlanErrorReason,
} from "@bartendingapp/shared";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { track } from "@/analytics/posthog-client";
import { useMocktail } from "@/recipes/mocktail-context";
import { useAddPartyPlanDrink, useCreatePartyPlan, usePartyPlans } from "./use-party-plans";

// The recipe page's "Add to party" chooser (spec 0072 AC-4): the user's plans,
// each marked added or full, plus "New plan", which creates a plan with the
// default name and AC-1 defaults and adds this recipe. The recipe page itself
// is hidden in mocktails only mode when the recipe is not mocktail safe
// (spec 0063), so the chooser only ever offers what the mode allows (AC-12).
//
// Spec 0097 AC-16: with the recipe page mocktail switch on, it adds the
// mocktail version when the drink has a full one, else the original, and
// says which. It reads both from MocktailProvider, so it renders inside it;
// outside one (no switch) it behaves exactly as before.

const L = PARTY_PLAN_LIMITS;

const itemClass =
  "flex items-center justify-between gap-three px-four py-two text-label outline-none data-[highlighted]:bg-surface-selected data-[disabled]:opacity-50 data-[disabled]:cursor-not-allowed focus-visible:outline-2 focus-visible:outline-solid focus-visible:-outline-offset-2 focus-visible:outline-focus";

type Outcome =
  | { kind: "added"; planId: string; result: AddToPartyOutcome }
  | { kind: "error"; reason: PartyPlanErrorReason };

export function AddToParty({ recipeId }: { recipeId: string }) {
  const t = useTranslations("party");
  const locale = useLocale() as Locale;
  const [open, setOpen] = useState(false);
  const [outcome, setOutcome] = useState<Outcome | null>(null);
  // Fetched only once the chooser opens, so a recipe page view costs nothing.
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
              platform: "web",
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
    setOutcome(null);
    createPlan.mutate(
      {
        name: t("defaultPlanName"),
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
      ? t("planLimit", { max: formatNumber(L.maxPlans, locale, 0) })
      : reason === "drink_limit"
        ? t("planFull", { max: formatNumber(L.maxDrinks, locale, 0) })
        : t("addDrinkFailed");

  return (
    <div className="flex flex-col items-start gap-one print:hidden">
      <DropdownMenu.Root
        open={open}
        onOpenChange={(next) => {
          setOpen(next);
          if (next) setRequested(true);
        }}
      >
        <DropdownMenu.Trigger asChild>
          <button
            type="button"
            disabled={busy}
            className="inline-flex items-center justify-center gap-two rounded-medium border border-border bg-surface px-four py-two text-label font-medium text-text transition-colors hover:bg-surface-selected disabled:cursor-not-allowed disabled:opacity-50"
          >
            {t("addToParty")}
          </button>
        </DropdownMenu.Trigger>
        <DropdownMenu.Portal>
          <DropdownMenu.Content
            align="start"
            sideOffset={4}
            className="max-h-80 min-w-56 overflow-y-auto rounded-medium border border-border-subtle bg-surface-elevated py-two shadow-lg"
          >
            {plans.isPending ? (
              <div className="flex justify-center px-four py-two">
                <Spinner label={t("loading")} />
              </div>
            ) : plans.isError ? (
              <Text variant="bodySmall" className="px-four py-two text-danger">
                {t("loadError")}
              </Text>
            ) : (
              plans.data.map((plan) => {
                const added = plan.recipeIds.includes(recipeId);
                const full = !added && plan.recipeIds.length >= L.maxDrinks;
                return (
                  <DropdownMenu.Item
                    key={plan.id}
                    // AC-16: a mocktail add may pick a plan that already has
                    // the drink; nothing changes and the message says so.
                    disabled={(added && !asMocktail) || full}
                    onSelect={() => addTo(plan.id)}
                    className={itemClass}
                  >
                    <span className="truncate">{plan.name}</span>
                    {(added || full) && (
                      <Text variant="bodySmall" as="span" muted>
                        {added ? t("chooserAdded") : t("chooserFull")}
                      </Text>
                    )}
                  </DropdownMenu.Item>
                );
              })
            )}
            <DropdownMenu.Separator className="my-one h-px bg-border" />
            <DropdownMenu.Item
              disabled={plans.isSuccess && plans.data.length >= L.maxPlans}
              onSelect={addToNewPlan}
              className={itemClass}
            >
              {t("newPlan")}
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>

      {busy && (
        <Text variant="bodySmall" muted role="status">
          {t("adding")}
        </Text>
      )}
      {outcome?.kind === "added" && outcome.result === "already_in_plan" && (
        <Text variant="bodySmall" role="status">
          {t("alreadyInPlanMocktail")}
        </Text>
      )}
      {outcome?.kind === "added" && outcome.result === "added_original" && (
        <Text variant="bodySmall" role="status">
          {t("addedAsOriginal")}
        </Text>
      )}
      {outcome?.kind === "added" && outcome.result === "added" && (
        <Text variant="bodySmall" role="status">
          {t.rich("addedToPlan", {
            link: (chunks) => (
              <Link href={`/party/${outcome.planId}`} className="underline">
                {chunks}
              </Link>
            ),
          })}
        </Text>
      )}
      {outcome?.kind === "error" && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {errorText(outcome.reason)}
        </Text>
      )}
    </div>
  );
}
