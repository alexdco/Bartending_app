"use client";

import { useEffect, useMemo, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  BATCH_UNITS,
  buildPartyPlanPrintedEvent,
  PARTY_PLAN_LIMITS,
  batchUnitLabel,
  canSendPlan,
  formatNumber,
  formatPartyDate,
  mergePartyList,
  parsePlanInteger,
  partyPlanErrorReason,
  planDrinkBatches,
  reconcileTicks,
  toSendItems,
  validatePlanName,
  type Locale,
  type PartyPlan,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { LinkButton } from "@/components/link-button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link, useRouter } from "@/i18n/navigation";
import { useMocktailsQuery } from "@/mocktails/use-mocktails-query";
import { usePantry } from "@/pantry/use-pantry";
import { PartyDrinkCard } from "./party-drink-card";
import { PartyMergedList } from "./party-merged-list";
import { PartyPlanSharing } from "./party-plan-sharing";
import { PartyRecipeSearch } from "./party-recipe-search";
import { useAutosaveField } from "./use-autosave-field";
import {
  useDeletePartyPlan,
  usePartyDrinkDetails,
  usePartyPlan,
  useSendPartyList,
  useUpdatePartyPlan,
} from "./use-party-plans";

// One party plan (spec 0072 AC-1 to AC-14, AC-17): the header saves itself,
// each drink shows its batch, and the merged list sends ticked lines to the
// shopping list. Every derived value comes from partyPlan.ts at render time.

const L = PARTY_PLAN_LIMITS;

const sameTicks = (a: ReadonlyMap<string, boolean>, b: ReadonlyMap<string, boolean>) =>
  a.size === b.size && [...a].every(([id, ticked]) => b.get(id) === ticked);

export function PartyPlanPageClient({ id, siteOrigin }: { id: string; siteOrigin: string }) {
  const t = useTranslations("party");
  const tCommon = useTranslations("common");
  const plan = usePartyPlan(id);

  if (plan.error) {
    return (
      <PageFrame>
        <EmptyState
          title={tCommon("somethingWentWrong")}
          description={t("planLoadError")}
          action={<Button onClick={() => plan.refetch()}>{tCommon("retry")}</Button>}
        />
      </PageFrame>
    );
  }
  if (plan.isPending) {
    return (
      <PageFrame>
        <div className="flex justify-center py-six">
          <Spinner label={t("loadingPlan")} />
        </div>
      </PageFrame>
    );
  }
  if (plan.data === null) {
    return (
      <PageFrame>
        <EmptyState
          title={t("notFoundTitle")}
          description={t("notFoundDescription")}
          action={<LinkButton href="/party">{t("backToPlans")}</LinkButton>}
        />
      </PageFrame>
    );
  }
  return (
    <PageFrame>
      <PlanSheetView plan={plan.data} siteOrigin={siteOrigin} />
    </PageFrame>
  );
}

function PageFrame({ children }: { children: ReactNode }) {
  return (
    <div className="flex flex-col gap-four p-six print:gap-three print:p-0">
      <div className="contents print:hidden">
        <BackButton fallbackHref="/party" />
      </div>
      {children}
    </div>
  );
}

function PlanSheetView({ plan, siteOrigin }: { plan: PartyPlan; siteOrigin: string }) {
  const t = useTranslations("party");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const { mocktailsOnly } = useMocktailsQuery();
  const details = usePartyDrinkDetails(plan.drinks.map((drink) => drink.recipeId));
  const pantry = usePantry();
  const sendList = useSendPartyList(plan.id);
  const deletePlan = useDeletePartyPlan();

  // AC-18: one event per print, from the Print button or a browser shortcut,
  // since both go through the window beforeprint event.
  useEffect(() => {
    const onBeforePrint = () => {
      const event = buildPartyPlanPrintedEvent({ source: "owner" });
      track(event.name, event.properties);
    };
    window.addEventListener("beforeprint", onBeforePrint);
    return () => window.removeEventListener("beforeprint", onBeforePrint);
  }, []);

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

  const confirmDelete = () => {
    if (window.confirm(t("confirmDelete", { name: plan.name }))) {
      deletePlan.mutate(plan.id, { onSuccess: () => router.push("/party") });
    }
  };

  const plannedText = t("plannedTotal", {
    planned: formatNumber(sheet.plannedTotal, locale, 0),
    actual: formatNumber(sheet.actualTotal, locale, 0),
  });

  return (
    <>
      {/* AC-17: the printed sheet carries the header as text, not fields. */}
      <header className="hidden flex-col gap-one print:flex">
        <Text variant="display" as="p">
          {plan.name}
        </Text>
        <Text variant="body">
          {[
            plan.partyDate === null ? null : formatPartyDate(plan.partyDate, locale),
            t("guestsSummary", {
              guests: formatNumber(plan.guestCount, locale, 0),
              perGuest: formatNumber(plan.drinksPerGuest, locale, 0),
            }),
          ]
            .filter((part): part is string => part !== null)
            .join(" · ")}
        </Text>
        <Text variant="body">{plannedText}</Text>
      </header>

      <div className="flex flex-col gap-four print:hidden">
        <div className="flex flex-wrap items-center justify-between gap-two">
          <Text variant="display" as="h1">
            {plan.name}
          </Text>
          <div className="flex gap-two">
            <Button variant="secondary" disabled={stillLoading} onClick={() => window.print()}>
              {t("print")}
            </Button>
            <Button variant="secondary" disabled={deletePlan.isPending} onClick={confirmDelete}>
              {t("deletePlan")}
            </Button>
          </div>
        </div>
        {deletePlan.isError && (
          <Text variant="bodySmall" className="text-danger" role="alert">
            {t("deleteFailed")}
          </Text>
        )}
        <PlanHeaderFields plan={plan} />
        <Text variant="label" role="status">
          {plannedText}
        </Text>
        {/* Spec 0089 AC-1: an older offline cached plan has no field and reads as off. */}
        <PartyPlanSharing
          planId={plan.id}
          name={plan.name}
          shareToken={plan.shareToken ?? null}
          siteOrigin={siteOrigin}
        />
      </div>

      <section className="flex flex-col gap-three">
        <Text variant="heading" as="h2">
          {t("drinksHeading")}
        </Text>
        <PartyRecipeSearch
          planId={plan.id}
          recipeIds={plan.drinks.map((drink) => drink.recipeId)}
        />
        {sheet.drinks.length === 0 ? (
          <Text variant="body" muted>
            {t("noDrinks")}
          </Text>
        ) : (
          <div className="flex flex-col gap-three">
            {sheet.drinks.map((drink) => (
              <PartyDrinkCard
                key={drink.recipeId}
                planId={plan.id}
                drink={drink}
                mocktailsOnly={mocktailsOnly}
              />
            ))}
          </div>
        )}
      </section>

      {sheet.drinks.length > 0 && (
        <section className="flex flex-col gap-three break-before-auto">
          <Text variant="heading" as="h2">
            {t("listHeading")}
          </Text>
          {!pantryReady || stillLoading ? (
            <div className="flex justify-center py-four">
              <Spinner label={t("loadingList")} />
            </div>
          ) : lines.length === 0 ? (
            <Text variant="body" muted>
              {t("listEmpty")}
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
          <div className="flex flex-col gap-two print:hidden">
            <Button className="self-start" disabled={!canSend || sendList.isPending} onClick={send}>
              {t("send")}
            </Button>
            {sendBlocked && (
              <Text variant="bodySmall" muted role="status">
                {t("sendBlocked")}
              </Text>
            )}
            {sendList.isError && (
              <Text variant="bodySmall" className="text-danger" role="alert">
                {partyPlanErrorReason(sendList.error) === "not_found"
                  ? t("notFoundDescription")
                  : t("sendFailed")}
              </Text>
            )}
            {sentCount !== null && !sendList.isError && (
              <Text variant="bodySmall" role="status">
                {t.rich("sent", {
                  count: sentCount,
                  link: (chunks) => (
                    <Link href="/shopping-list" className="underline">
                      {chunks}
                    </Link>
                  ),
                })}
              </Text>
            )}
          </div>
        </section>
      )}
    </>
  );
}

function PlanHeaderFields({ plan }: { plan: PartyPlan }) {
  const t = useTranslations("party");
  const tBatch = useTranslations("batch");
  const locale = useLocale() as Locale;
  const update = useUpdatePartyPlan(plan.id);

  const name = useAutosaveField<string>({
    value: plan.name,
    format: (value) => value,
    parse: validatePlanName,
    save: (value) => update.mutate({ name: value }),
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
    <div className="flex flex-col gap-three">
      <Input
        label={t("nameLabel")}
        value={name.input}
        maxLength={L.nameMaxLength}
        onChange={(event) => name.onChange(event.target.value)}
        onBlur={name.onBlur}
        error={name.invalid ? t("nameError") : undefined}
      />
      <Input
        label={t("dateLabel")}
        type="date"
        value={plan.partyDate ?? ""}
        onChange={(event) =>
          update.mutate({ partyDate: event.target.value === "" ? null : event.target.value })
        }
      />
      <div className="flex flex-wrap gap-three">
        <Input
          label={t("guestsLabel")}
          inputMode="numeric"
          value={guests.input}
          onChange={(event) => guests.onChange(event.target.value)}
          onBlur={guests.onBlur}
          error={guests.invalid ? t("guestsError") : undefined}
        />
        <Input
          label={t("perGuestLabel")}
          inputMode="numeric"
          value={perGuest.input}
          onChange={(event) => perGuest.onChange(event.target.value)}
          onBlur={perGuest.onBlur}
          error={perGuest.invalid ? t("perGuestError") : undefined}
        />
      </div>
      <div className="flex flex-col gap-one">
        <Text variant="label">{tBatch("unit")}</Text>
        <div className="flex flex-wrap gap-one" role="group" aria-label={tBatch("unit")}>
          {BATCH_UNITS.map((candidate) => (
            <Chip
              key={candidate}
              selected={plan.unit === candidate}
              onSelectedChange={() => {
                if (candidate !== plan.unit) update.mutate({ unit: candidate });
              }}
            >
              {batchUnitLabel(candidate, locale)}
            </Chip>
          ))}
        </div>
      </div>
      {update.isError && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("saveFailed")}
        </Text>
      )}
    </div>
  );
}
