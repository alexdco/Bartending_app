"use client";

import { useEffect, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  BATCH_UNITS,
  batchUnitLabel,
  buildPartyPlanPrintedEvent,
  formatNumber,
  formatPartyDate,
  mergePartyList,
  planDrinkBatches,
  type BatchUnit,
  type Locale,
  type SharedPartyPlan,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { LinkButton } from "@/components/link-button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { PartyDrinkCard } from "./party-drink-card";
import { PartyMergedList } from "./party-merged-list";
import { SharedPartyPlanUnavailable } from "./shared-party-plan-unavailable";
import { usePartyDrinkDetails, useSharedPartyPlan } from "./use-party-plans";

// Spec 0089 AC-2 to AC-9: a party plan shared read only. The server already
// confirmed the link was live and passed the plan from its anon read; the
// client refetches with the viewer's session for the current plan and the
// owner check ("Open your plan"). Batches and the merged list come from the
// same partyPlan.ts calls as the owner page, in the viewer's view unit and
// under the viewer's mocktails mode. If the link dies between the server
// render and the client fetch, the AC-6 message replaces the plan.

export function SharedPartyPlanPageClient({
  token,
  initialPlan,
}: {
  token: string;
  initialPlan: SharedPartyPlan;
}) {
  const t = useTranslations("party");
  const tCommon = useTranslations("common");
  const shared = useSharedPartyPlan(token);

  if (shared.data === null) {
    return (
      <div className="flex flex-col gap-four p-six">
        <SharedPartyPlanUnavailable />
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-four p-six print:gap-three print:p-0">
      {shared.error && shared.data === undefined ? (
        <EmptyState
          title={tCommon("somethingWentWrong")}
          description={t("planLoadError")}
          action={<Button onClick={() => shared.refetch()}>{tCommon("retry")}</Button>}
        />
      ) : (
        <SharedPlanSheet plan={shared.data ?? initialPlan} />
      )}
    </div>
  );
}

function SharedPlanSheet({ plan }: { plan: SharedPartyPlan }) {
  const t = useTranslations("party");
  const tBatch = useTranslations("batch");
  const locale = useLocale() as Locale;
  const { mocktailsOnly, ready } = useMocktailsQuery();
  const details = usePartyDrinkDetails(plan.drinks.map((drink) => drink.recipeId));
  // AC-3: screen state only, seeded from the plan's unit, never saved.
  const [viewUnit, setViewUnit] = useState<BatchUnit>(plan.unit);

  // AC-8, AC-12: one event per print, from the button or a browser shortcut.
  useEffect(() => {
    const onBeforePrint = () => {
      const event = buildPartyPlanPrintedEvent({ source: "shared" });
      track(event.name, event.properties);
    };
    window.addEventListener("beforeprint", onBeforePrint);
    return () => window.removeEventListener("beforeprint", onBeforePrint);
  }, []);

  const sheet = planDrinkBatches({
    guestCount: plan.guestCount,
    drinksPerGuest: plan.drinksPerGuest,
    unit: viewUnit,
    drinks: plan.drinks.map((drink) => ({ ...drink, detail: details.get(drink.recipeId) })),
    mocktailsOnly,
    locale,
  });
  const lines = mergePartyList(sheet.drinks);
  // AC-4: nothing renders until the viewer's mocktails mode is known.
  const stillLoading = !ready || sheet.drinks.some((drink) => drink.state === "loading");

  const summary = [
    plan.partyDate === null ? null : formatPartyDate(plan.partyDate, locale),
    t("guestsSummary", {
      guests: formatNumber(plan.guestCount, locale, 0),
      perGuest: formatNumber(plan.drinksPerGuest, locale, 0),
    }),
  ]
    .filter((part): part is string => part !== null)
    .join(" · ");

  return (
    <>
      <header className="flex flex-col gap-two">
        <div className="flex flex-wrap items-start justify-between gap-three">
          <div className="flex min-w-0 flex-col gap-one">
            <Text variant="display" as="h1" className="break-words">
              {plan.name}
            </Text>
            {plan.ownerDisplayName !== null && (
              <Text variant="body" muted>
                {t("sharedBy", { name: plan.ownerDisplayName })}
              </Text>
            )}
          </div>
          <div className="flex flex-wrap gap-two print:hidden">
            {plan.ownedPlanId !== null && (
              <LinkButton href={`/party/${plan.ownedPlanId}`}>{t("openYourPlan")}</LinkButton>
            )}
            <Button variant="secondary" disabled={stillLoading} onClick={() => window.print()}>
              {t("print")}
            </Button>
          </div>
        </div>
        <Text variant="body">{summary}</Text>
        <Text variant="label" role="status">
          {t("plannedTotal", {
            planned: formatNumber(sheet.plannedTotal, locale, 0),
            actual: formatNumber(sheet.actualTotal, locale, 0),
          })}
        </Text>
      </header>

      <div className="flex flex-col gap-one print:hidden">
        <Text variant="label" id="shared-plan-unit">
          {tBatch("unit")}
        </Text>
        <div className="flex flex-wrap gap-one" role="group" aria-labelledby="shared-plan-unit">
          {BATCH_UNITS.map((candidate) => (
            <Chip
              key={candidate}
              selected={viewUnit === candidate}
              onSelectedChange={() => setViewUnit(candidate)}
            >
              {batchUnitLabel(candidate, locale)}
            </Chip>
          ))}
        </div>
      </div>

      <section className="flex flex-col gap-three">
        <Text variant="heading" as="h2">
          {t("drinksHeading")}
        </Text>
        {sheet.drinks.length === 0 ? (
          <Text variant="body" muted>
            {t("sharedNoDrinks")}
          </Text>
        ) : stillLoading ? (
          <div className="flex justify-center py-four">
            <Spinner label={t("loadingPlan")} />
          </div>
        ) : (
          <div className="flex flex-col gap-three">
            {sheet.drinks.map((drink) => (
              <PartyDrinkCard key={drink.recipeId} readOnly drink={drink} />
            ))}
          </div>
        )}
      </section>

      <section className="flex flex-col gap-three break-before-auto">
        <Text variant="heading" as="h2">
          {t("listHeading")}
        </Text>
        {stillLoading ? (
          <div className="flex justify-center py-four">
            <Spinner label={t("loadingList")} />
          </div>
        ) : lines.length === 0 ? (
          <Text variant="body" muted>
            {t("sharedListEmpty")}
          </Text>
        ) : (
          <PartyMergedList readOnly lines={lines} unit={viewUnit} />
        )}
      </section>
    </>
  );
}
