"use client";

import { useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  DILUTION_LEVELS,
  PARTY_PLAN_LIMITS,
  buildRecipeSlugPath,
  formatNumber,
  buildPartyDrinkMocktailToggledEvent,
  hasFullMocktailVersion,
  parsePlanInteger,
  validateCustomDilutionPercent,
  type DilutionLevel,
  type Locale,
  type PlannedDrink,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { BatchResultLines } from "@/recipes/batch-result-lines";
import { MocktailSwitch } from "@/recipes/mocktail-controls";
import { track } from "@/analytics/posthog-client";
import { useDilutionLabel } from "./dilution-label";
import { useAutosaveField } from "./use-autosave-field";
import { useRemovePartyPlanDrink, useUpdatePartyPlanDrink } from "./use-party-plans";

// One drink in a plan (spec 0072 AC-5 to AC-7, AC-12, AC-13): its servings
// (an even share unless overridden), its saved dilution, and its batch from
// computeBatch. Drinks that do not count show why instead of a batch.
// Spec 0097 AC-12 to AC-15: a drink can be served as its mocktail version
// (the batch then uses its rank 1 swaps, computed in planDrinkBatches); one
// that lost its full mocktail version says so and takes no share.

export function partyDrinkElementId(recipeId: string) {
  return `party-drink-${recipeId}`;
}

type ServingsValue = number | "even";

interface EditableDrinkCardProps {
  planId: string;
  drink: PlannedDrink;
  /** Spec 0097 AC-2: in mocktails only mode (or the adult filter) there is no mocktail switch. */
  mocktailsOnly: boolean;
}

/**
 * The owner's editable card, or (readOnly, spec 0089 AC-2, AC-5) the shared
 * plan's card: servings and dilution as text, no Remove, no fields.
 */
export type PartyDrinkCardProps =
  (EditableDrinkCardProps & { readOnly?: false }) | { readOnly: true; drink: PlannedDrink };

export function PartyDrinkCard(props: PartyDrinkCardProps) {
  return props.readOnly ? (
    <DrinkCardView
      drink={props.drink}
      readOnly
      removeButton={null}
      removeError={null}
      serveOriginal={null}
      mocktailError={null}
      settings={<ReadOnlySettings drink={props.drink} />}
    />
  ) : (
    <EditableDrinkCard
      planId={props.planId}
      drink={props.drink}
      mocktailsOnly={props.mocktailsOnly}
    />
  );
}

function EditableDrinkCard({ planId, drink, mocktailsOnly }: EditableDrinkCardProps) {
  const t = useTranslations("party");
  const tCommon = useTranslations("common");
  const removeDrink = useRemovePartyPlanDrink(planId);
  // AC-12, AC-14: the switch and "Serve the original" save through the
  // existing update path; a failed save reverts and shows the plan error.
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
            platform: "web",
          });
          track(event.name, event.properties);
        },
      },
    );
  const mocktailError = mocktailUpdate.isError ? (
    <Text variant="bodySmall" className="text-danger" role="alert">
      {t("saveFailed")}
    </Text>
  ) : null;
  // AC-12: shown once the detail loaded, when the drink has a full mocktail
  // version or is already on (so it can always be turned off), never under AC-2.
  const showMocktailSwitch =
    !mocktailsOnly &&
    drink.detail !== null &&
    drink.state !== "mocktail_lost" &&
    (drink.asMocktail || hasFullMocktailVersion(drink.detail));

  const removeButton = (
    <Button
      variant="secondary"
      className="print:hidden"
      disabled={removeDrink.isPending}
      onClick={() => removeDrink.mutate(drink.recipeId)}
    >
      {tCommon("remove")}
    </Button>
  );
  const removeError = removeDrink.isError ? (
    <Text variant="bodySmall" className="text-danger" role="alert">
      {t("removeDrinkFailed")}
    </Text>
  ) : null;

  return (
    <DrinkCardView
      drink={drink}
      readOnly={false}
      removeButton={removeButton}
      removeError={removeError}
      serveOriginal={
        <Button
          variant="secondary"
          className="w-fit print:hidden"
          disabled={mocktailUpdate.isPending}
          onClick={() => setAsMocktail(false)}
        >
          {t("serveOriginal")}
        </Button>
      }
      mocktailError={mocktailError}
      settings={
        <>
          {showMocktailSwitch && (
            <div className="flex flex-col gap-one print:hidden">
              <MocktailSwitch
                enabled={drink.asMocktail}
                onChange={setAsMocktail}
                label={t("serveAsMocktail")}
                disabled={mocktailUpdate.isPending}
              />
              {mocktailError}
            </div>
          )}
          <ServingsField planId={planId} drink={drink} mocktailsOnly={mocktailsOnly} />
          <DilutionField planId={planId} drink={drink} mocktailsOnly={mocktailsOnly} />
        </>
      }
    />
  );
}

/** Spec 0089 AC-2: the saved dilution (or the method default) as text. */
function ReadOnlySettings({ drink }: { drink: PlannedDrink }) {
  const tBatch = useTranslations("batch");
  const { describe } = useDilutionLabel();
  return (
    <Text variant="bodySmall" muted>
      {`${tBatch("dilution")}: ${describe(drink.dilutionLevel, drink.customDilutionPercent)}`}
    </Text>
  );
}

function DrinkCardView({
  drink,
  readOnly,
  removeButton,
  removeError,
  serveOriginal,
  mocktailError,
  settings,
}: {
  drink: PlannedDrink;
  readOnly: boolean;
  removeButton: ReactNode;
  removeError: ReactNode;
  /** Spec 0097 AC-14: the owner action on a lost mocktail; null on the shared page (AC-15). */
  serveOriginal: ReactNode;
  mocktailError: ReactNode;
  settings: ReactNode;
}) {
  const t = useTranslations("party");
  const tMocktails = useTranslations("mocktails");
  const tMocktail = useTranslations("mocktail");

  const id = partyDrinkElementId(drink.recipeId);

  if (drink.state === "loading") {
    return (
      <Card id={id} tabIndex={-1} className="flex justify-center">
        <Spinner label={t("loadingDrink")} />
      </Card>
    );
  }

  if (drink.state === "unavailable" || drink.state === "mocktail_hidden" || drink.detail === null) {
    return (
      <Card id={id} tabIndex={-1} className="flex flex-col gap-two">
        <div className="flex items-center justify-between gap-two">
          <Text variant="body">
            {drink.state === "mocktail_hidden"
              ? tMocktails("unavailableTitle")
              : t("drinkUnavailable")}
          </Text>
          {removeButton}
        </div>
        {removeError}
      </Card>
    );
  }

  const detail = drink.detail;
  const recipeLink = (
    <Link
      href={`/recipes/${buildRecipeSlugPath(detail.id, detail.name, detail.baseName)}${drink.asMocktail ? "?mocktail=1" : ""}`}
      className="hover:underline"
    >
      <Text variant="heading" as="h3">
        {detail.name}
      </Text>
    </Link>
  );

  // Spec 0097 AC-14, AC-15: never served silently as the alcoholic version.
  if (drink.state === "mocktail_lost") {
    return (
      <Card id={id} tabIndex={-1} className="flex flex-col gap-two break-inside-avoid">
        <div className="flex items-start justify-between gap-two">
          {recipeLink}
          {removeButton}
        </div>
        <Text variant="body" role="status">
          {t("mocktailLost")}
        </Text>
        {serveOriginal}
        {mocktailError}
        {removeError}
      </Card>
    );
  }

  return (
    <Card id={id} tabIndex={-1} className="flex flex-col gap-three break-inside-avoid">
      <div className="flex items-start justify-between gap-two">
        <div className="flex flex-col">
          {recipeLink}
          {/* Spec 0097 AC-13, AC-18: real text, the badge string reused. */}
          {drink.asMocktail && (
            <Text variant="bodySmall" className="text-accent">
              {tMocktail("mocktailVersion")}
            </Text>
          )}
          {drink.servings !== null && (
            <Text variant="bodySmall" muted>
              {t("servingsCount", { count: drink.servings })}
            </Text>
          )}
        </div>
        {removeButton}
      </div>
      {removeError}

      {settings}

      {drink.state === "zero_servings" && (
        <Text variant="body" role="status">
          {readOnly ? t("sharedZeroServings") : t("zeroServings")}
        </Text>
      )}
      {drink.state === "over_cap" && (
        <Text variant="body" className="text-danger" role="alert">
          {readOnly ? t("sharedOverCap") : t("overCap")}
        </Text>
      )}
      {drink.batch !== null && <BatchResultLines result={drink.batch} />}
    </Card>
  );
}

function ServingsField({ planId, drink }: EditableDrinkCardProps) {
  const t = useTranslations("party");
  const locale = useLocale() as Locale;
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
    <div className="flex flex-col gap-one print:hidden">
      <Input
        label={t("servingsOverrideLabel")}
        inputMode="numeric"
        value={field.input}
        onChange={(event) => field.onChange(event.target.value)}
        onBlur={field.onBlur}
        placeholder={
          drink.evenShare === null ? undefined : formatNumber(drink.evenShare, locale, 0)
        }
        error={
          field.invalid
            ? t("servingsOverrideError", {
                max: formatNumber(PARTY_PLAN_LIMITS.servingsOverrideMax, locale, 0),
              })
            : undefined
        }
      />
      <Text variant="bodySmall" muted>
        {drink.servingsOverride === null ? t("evenShareHint") : t("overrideHint")}
      </Text>
      {updateDrink.isError && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("saveFailed")}
        </Text>
      )}
    </div>
  );
}

function DilutionField({ planId, drink }: EditableDrinkCardProps) {
  const t = useTranslations("batch");
  const tParty = useTranslations("party");
  const locale = useLocale() as Locale;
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

  const { label } = useDilutionLabel();

  return (
    <div className="flex flex-col gap-one print:hidden">
      <Text variant="label">{t("dilution")}</Text>
      <div className="flex flex-wrap gap-one" role="group" aria-label={t("dilution")}>
        {DILUTION_LEVELS.map((level) => (
          <Chip key={level} selected={shownLevel === level} onSelectedChange={() => pick(level)}>
            {label(level)}
          </Chip>
        ))}
      </div>
      {shownLevel === "custom" && (
        <Input
          label={t("customDilutionLabel")}
          inputMode="decimal"
          value={custom.input}
          onChange={(event) => custom.onChange(event.target.value)}
          onBlur={custom.onBlur}
          placeholder={t("customDilutionPlaceholder")}
          error={custom.invalid && custom.input !== "" ? t("customDilutionError") : undefined}
        />
      )}
      {updateDrink.isError && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {tParty("saveFailed")}
        </Text>
      )}
    </div>
  );
}
