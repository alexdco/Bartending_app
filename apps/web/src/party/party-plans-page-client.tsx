"use client";

import { useState, type FormEvent } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  BATCH_UNITS,
  PARTY_PLAN_LIMITS,
  batchUnitLabel,
  formatNumber,
  parsePlanInteger,
  partyPlanErrorReason,
  validatePlanName,
  type BatchUnit,
  type Locale,
} from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link, useRouter } from "@/i18n/navigation";
import { PantryShoppingSwitcher } from "@/pantry/pantry-shopping-switcher";
import { formatPartyDate } from "./party-date";
import { useCreatePartyPlan, useDeletePartyPlan, usePartyPlans } from "./use-party-plans";

// Spec 0072 AC-1 and AC-2: the Party plans page lists the user's plans and
// creates new ones; AC-16 names the 50 plan limit inline.

const L = PARTY_PLAN_LIMITS;

export function PartyPlansPageClient() {
  const t = useTranslations("party");
  const tCommon = useTranslations("common");
  const locale = useLocale() as Locale;
  const plans = usePartyPlans();
  const deletePlan = useDeletePartyPlan();
  const [creating, setCreating] = useState(false);

  const atLimit = (plans.data ?? []).length >= L.maxPlans;

  const confirmDelete = (id: string, name: string) => {
    if (window.confirm(t("confirmDelete", { name }))) {
      deletePlan.mutate(id);
    }
  };

  return (
    <div className="flex flex-col gap-four p-six">
      <BackButton />
      <div className="flex flex-wrap items-center gap-two">
        <Text variant="display" as="h1">
          {t("title")}
        </Text>
        <PantryShoppingSwitcher />
      </div>
      <Text variant="body" muted>
        {t("intro")}
      </Text>

      {creating ? (
        <NewPlanForm onCancel={() => setCreating(false)} />
      ) : plans.isSuccess && plans.data.length > 0 ? (
        <div className="flex flex-col gap-one">
          <Button className="self-start" disabled={atLimit} onClick={() => setCreating(true)}>
            {t("newPlan")}
          </Button>
          {atLimit && (
            <Text variant="bodySmall" muted role="status">
              {t("planLimit", { max: formatNumber(L.maxPlans, locale, 0) })}
            </Text>
          )}
        </div>
      ) : null}

      {deletePlan.isError && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("deleteFailed")}
        </Text>
      )}

      <section className="flex flex-col gap-two">
        {plans.error ? (
          <EmptyState
            title={tCommon("somethingWentWrong")}
            description={t("loadError")}
            action={<Button onClick={() => plans.refetch()}>{tCommon("retry")}</Button>}
          />
        ) : plans.isPending ? (
          <div className="flex justify-center py-six">
            <Spinner label={t("loading")} />
          </div>
        ) : plans.data.length === 0 ? (
          creating ? null : (
            <EmptyState
              title={t("emptyTitle")}
              description={t("emptyDescription")}
              action={<Button onClick={() => setCreating(true)}>{t("newPlan")}</Button>}
            />
          )
        ) : (
          <ul className="flex flex-col gap-one">
            {plans.data.map((plan) => (
              <li
                key={plan.id}
                className="flex items-center justify-between gap-two rounded-medium border border-border bg-surface px-three py-two"
              >
                <Link href={`/party/${plan.id}`} className="flex min-w-0 flex-col hover:underline">
                  <Text variant="body" className="truncate">
                    {plan.name}
                  </Text>
                  <Text variant="bodySmall" muted>
                    {[
                      plan.partyDate === null ? null : formatPartyDate(plan.partyDate, locale),
                      t("drinkCount", { count: plan.recipeIds.length }),
                    ]
                      .filter((part): part is string => part !== null)
                      .join(" · ")}
                  </Text>
                </Link>
                <Button variant="secondary" onClick={() => confirmDelete(plan.id, plan.name)}>
                  {tCommon("delete")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </section>
    </div>
  );
}

function NewPlanForm({ onCancel }: { onCancel: () => void }) {
  const t = useTranslations("party");
  const tCommon = useTranslations("common");
  const tBatch = useTranslations("batch");
  const locale = useLocale() as Locale;
  const router = useRouter();
  const createPlan = useCreatePartyPlan();

  const [name, setName] = useState("");
  const [partyDate, setPartyDate] = useState("");
  const [guests, setGuests] = useState(String(L.guestCountDefault));
  const [perGuest, setPerGuest] = useState(String(L.drinksPerGuestDefault));
  const [unit, setUnit] = useState<BatchUnit>("oz");
  const [submitted, setSubmitted] = useState(false);

  const validName = validatePlanName(name);
  const guestCount = parsePlanInteger(guests, L.guestCountMin, L.guestCountMax);
  const drinksPerGuest = parsePlanInteger(perGuest, L.drinksPerGuestMin, L.drinksPerGuestMax);

  const handleSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    if (validName === null || guestCount === null || drinksPerGuest === null) {
      return;
    }
    createPlan.mutate(
      {
        name: validName,
        partyDate: partyDate === "" ? null : partyDate,
        guestCount,
        drinksPerGuest,
        unit,
      },
      { onSuccess: (created) => router.push(`/party/${created.id}`) },
    );
  };

  const reason = createPlan.isError ? partyPlanErrorReason(createPlan.error) : null;

  return (
    <Card className="flex flex-col gap-three">
      <Text variant="heading" as="h2">
        {t("newPlan")}
      </Text>
      <form className="flex flex-col gap-three" onSubmit={handleSubmit} noValidate>
        <Input
          label={t("nameLabel")}
          value={name}
          maxLength={L.nameMaxLength}
          onChange={(event) => setName(event.target.value)}
          error={(submitted || name !== "") && validName === null ? t("nameError") : undefined}
          placeholder={t("namePlaceholder")}
        />
        <Input
          label={t("dateLabel")}
          type="date"
          value={partyDate}
          onChange={(event) => setPartyDate(event.target.value)}
        />
        <div className="flex flex-wrap gap-three">
          <Input
            label={t("guestsLabel")}
            inputMode="numeric"
            value={guests}
            onChange={(event) => setGuests(event.target.value)}
            error={guestCount === null ? t("guestsError") : undefined}
          />
          <Input
            label={t("perGuestLabel")}
            inputMode="numeric"
            value={perGuest}
            onChange={(event) => setPerGuest(event.target.value)}
            error={drinksPerGuest === null ? t("perGuestError") : undefined}
          />
        </div>
        <div className="flex flex-col gap-one">
          <Text variant="label">{tBatch("unit")}</Text>
          <div className="flex flex-wrap gap-one" role="group" aria-label={tBatch("unit")}>
            {BATCH_UNITS.map((candidate) => (
              <Chip
                key={candidate}
                selected={unit === candidate}
                onSelectedChange={() => setUnit(candidate)}
              >
                {batchUnitLabel(candidate, locale)}
              </Chip>
            ))}
          </div>
        </div>
        {reason !== null && (
          <Text variant="bodySmall" className="text-danger" role="alert">
            {reason === "plan_limit"
              ? t("planLimit", { max: formatNumber(L.maxPlans, locale, 0) })
              : t("createFailed")}
          </Text>
        )}
        <div className="flex gap-two">
          <Button type="submit" disabled={createPlan.isPending}>
            {t("create")}
          </Button>
          <Button type="button" variant="secondary" onClick={onCancel}>
            {tCommon("cancel")}
          </Button>
        </div>
      </form>
    </Card>
  );
}
