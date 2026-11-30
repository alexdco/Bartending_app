"use client";

import { useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { Input } from "@/components/input";
import { Text } from "@/components/text";
import {
  BATCH_SCOPES,
  BATCH_UNITS,
  DEFAULT_PART_SIZE,
  DILUTION_LEVELS,
  PART_SIZE_RANGE,
  batchCountPluralValue,
  batchCountText,
  batchUnitLabel,
  computeBatch,
  formatNumber,
  dilutionHintMethod,
  initialDilutionState,
  pickDilution,
  syncDilutionState,
  hasPartIngredient,
  hasScalableIngredient,
  isBatchableIngredient,
  localizeDecimalText,
  partSizeInputForUnit,
  partSizeUnitFor,
  validateCustomDilutionPercent,
  validatePartSize,
  validateServings,
  type BatchCount,
  type BatchLine,
  type BatchScope,
  type BatchUnit,
  type DilutionHintMethod,
  type DilutionLevel,
  type Locale,
  type PartSizeUnit,
  type RecipeIngredientDetail,
  type RecipeMethod,
} from "@bartendingapp/shared";

export interface BatchPanelProps {
  recipeId: string;
  /** Picks the starting dilution and its hint (spec 0054 AC-10). */
  method: RecipeMethod | null;
  ingredients: RecipeIngredientDetail[];
  /** Follows the single serving toggle until the bartender picks one (spec 0035 AC-6). */
  unit: BatchUnit;
  onUnitChange: (unit: BatchUnit) => void;
}

const SCOPE_KEYS = {
  everything: "scopeEverything",
  alcohol_only: "scopeAlcoholOnly",
  except_citrus: "scopeExceptCitrus",
  custom: "scopeCustom",
} as const satisfies Record<BatchScope, string>;

const COUNT_KEYS = {
  dash: "countDash",
  splash: "countSplash",
  drop: "countDrop",
} as const satisfies Record<Exclude<BatchCount["unit"], "each">, string>;

const METHOD_HINT_KEYS = {
  stir: "methodHintStir",
  shake: "methodHintShake",
  build: "methodHintBuild",
  blend: "methodHintBlend",
} as const satisfies Record<DilutionHintMethod, string>;

export function BatchPanel({ recipeId, method, ingredients, unit, onUnitChange }: BatchPanelProps) {
  const t = useTranslations("batch");
  const locale = useLocale() as Locale;

  // A count reads with its plural word; a plain count ("each") is the number
  // alone. A dash or splash adds its "≈" volume once it reaches 1/4 oz
  // (spec 0054 AC-4).
  // A range shows both ends with the word once, chosen by the high end
  // ("2–3 dashes", spec 0054 AC-5).
  const countText = (count: BatchCount) =>
    count.unit === "each"
      ? batchCountText(count, locale)
      : t(COUNT_KEYS[count.unit], {
          count: batchCountPluralValue(count),
          value: batchCountText(count, locale),
        });

  const lineAmount = (line: BatchLine) => {
    // Stored measure text, with only its decimal separator localized (spec 0055 AC-4).
    if (line.state === "unscaled") {
      return line.measure === null ? null : localizeDecimalText(line.measure, locale);
    }
    if (line.count === null) return line.displayAmount;
    const count = countText(line.count);
    return line.approxAmount === null
      ? count
      : `${count} ${t("approx", { amount: line.approxAmount })}`;
  };

  const dilutionLabel = (level: DilutionLevel) => {
    if (level === "none") return t("dilutionNone");
    if (level === "custom") return t("dilutionCustom");
    return t("percent", { value: Number(level) });
  };

  const [servingsInput, setServingsInput] = useState("");
  const [scope, setScope] = useState<BatchScope>("everything");
  // The level starts at the method's default and resets only when a
  // different recipe opens; a refetch of the same recipe keeps the pick
  // (spec 0054 AC-10). Adjusted during render, like the part size below.
  const [dilution, setDilution] = useState(() => initialDilutionState(recipeId, method));
  const syncedDilution = syncDilutionState(dilution, recipeId, method);
  if (syncedDilution !== dilution) {
    setDilution(syncedDilution);
  }
  const dilutionLevel = syncedDilution.level;
  const hintMethod = dilutionHintMethod(syncedDilution);
  const [customDilutionInput, setCustomDilutionInput] = useState("");
  const [customSelectedIds, setCustomSelectedIds] = useState<Set<string>>(
    () => new Set(ingredients.map((i) => i.ingredientId)),
  );

  // The part size input's unit family follows the batch unit; when the
  // family switches, a valid value converts and an invalid one resets
  // (spec 0035 AC-3). Adjusted during render, React's pattern for state
  // derived from a changing prop.
  const partSizeUnit = partSizeUnitFor(unit);
  const [partSize, setPartSize] = useState<{ input: string; unit: PartSizeUnit }>(() => ({
    input: formatNumber(DEFAULT_PART_SIZE[partSizeUnit], locale, 2),
    unit: partSizeUnit,
  }));
  if (partSize.unit !== partSizeUnit) {
    setPartSize({
      input: partSizeInputForUnit(partSize.input, partSize.unit, partSizeUnit, locale),
      unit: partSizeUnit,
    });
  }

  const hasParts = hasPartIngredient(ingredients);

  const servings = servingsInput === "" ? null : validateServings(servingsInput);
  const servingsError = servingsInput !== "" && servings === null ? t("servingsError") : undefined;

  const customDilutionPercent =
    customDilutionInput === "" ? null : validateCustomDilutionPercent(customDilutionInput);
  const customDilutionError =
    dilutionLevel === "custom" && customDilutionInput !== "" && customDilutionPercent === null
      ? t("customDilutionError")
      : undefined;

  const partSizeValue = hasParts ? validatePartSize(partSize.input, partSize.unit) : null;
  // Limits go in as formatted strings: next-intl does not localize a plain
  // number argument (spec 0055 AC-12).
  const partSizeRange = PART_SIZE_RANGE[partSize.unit];
  const partSizeError =
    hasParts && partSizeValue === null
      ? t("partSizeError", {
          min: formatNumber(partSizeRange.min, locale, 2),
          max: formatNumber(partSizeRange.max, locale, 2),
          unit: partSize.unit,
        })
      : undefined;

  const canCompute =
    servings !== null &&
    (dilutionLevel !== "custom" || customDilutionPercent !== null) &&
    (!hasParts || partSizeValue !== null);

  const result = useMemo(() => {
    if (!canCompute || servings === null) {
      return null;
    }
    return computeBatch(
      ingredients.map((i) => ({
        ingredientId: i.ingredientId,
        name: i.name,
        measure: i.measure,
        amountValue: i.amountValue,
        amountMaxValue: i.amountMaxValue,
        amountUnit: i.amountUnit,
        category: i.category,
      })),
      {
        servings,
        scope,
        unit,
        dilutionLevel,
        customDilutionPercent,
        customSelectedIds,
        partSize: partSizeValue === null ? null : { value: partSizeValue, unit: partSize.unit },
        locale,
      },
    );
  }, [
    canCompute,
    ingredients,
    servings,
    scope,
    unit,
    dilutionLevel,
    customDilutionPercent,
    customSelectedIds,
    partSizeValue,
    partSize.unit,
    locale,
  ]);

  if (!hasScalableIngredient(ingredients)) {
    return null;
  }

  function handleScopeChange(next: BatchScope) {
    setScope(next);
    if (next === "custom") {
      setCustomSelectedIds(new Set(ingredients.map((i) => i.ingredientId)));
    }
  }

  function toggleCustomIngredient(id: string) {
    setCustomSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  return (
    // Spec 0071 AC-7: the printed card keeps a computed batch (the servings
    // choice on screen) but never the controls; with no batch, nothing prints.
    <Card className={`flex flex-col gap-three ${result ? "" : "print:hidden"}`}>
      <Text variant="heading" as="h2">
        {t("title")}
      </Text>

      <div className="contents print:hidden">
        <Input
          label={t("servings")}
          inputMode="numeric"
          value={servingsInput}
          onChange={(e) => setServingsInput(e.target.value)}
          error={servingsError}
          placeholder={t("servingsPlaceholder")}
        />

        <div className="flex flex-col gap-one">
          <Text variant="label">{t("scope")}</Text>
          <div className="flex flex-wrap gap-one" role="group" aria-label={t("scope")}>
            {BATCH_SCOPES.map((candidate) => (
              <Chip
                key={candidate}
                selected={scope === candidate}
                onSelectedChange={() => handleScopeChange(candidate)}
              >
                {t(SCOPE_KEYS[candidate])}
              </Chip>
            ))}
          </div>
        </div>

        {scope === "custom" && (
          <div className="flex flex-col gap-one">
            <Text variant="label">{t("include")}</Text>
            <ul className="flex flex-col gap-one">
              {ingredients.filter(isBatchableIngredient).map((ingredient) => (
                <li key={ingredient.ingredientId}>
                  <Chip
                    selected={customSelectedIds.has(ingredient.ingredientId)}
                    onSelectedChange={() => toggleCustomIngredient(ingredient.ingredientId)}
                  >
                    {ingredient.name}
                  </Chip>
                </li>
              ))}
            </ul>
          </div>
        )}

        <div className="flex flex-col gap-one">
          <Text variant="label">{t("unit")}</Text>
          <div className="flex flex-wrap gap-one" role="group" aria-label={t("unit")}>
            {BATCH_UNITS.map((candidate) => (
              <Chip
                key={candidate}
                selected={unit === candidate}
                onSelectedChange={() => onUnitChange(candidate)}
              >
                {batchUnitLabel(candidate, locale)}
              </Chip>
            ))}
          </div>
        </div>

        {hasParts && (
          <Input
            label={t("partSize", { unit: partSize.unit })}
            inputMode="decimal"
            value={partSize.input}
            onChange={(e) => setPartSize({ input: e.target.value, unit: partSize.unit })}
            error={partSizeError}
          />
        )}

        <div className="flex flex-col gap-one">
          <Text variant="label">{t("dilution")}</Text>
          <div className="flex flex-wrap gap-one" role="group" aria-label={t("dilution")}>
            {DILUTION_LEVELS.map((candidate) => (
              <Chip
                key={candidate}
                selected={dilutionLevel === candidate}
                onSelectedChange={() => setDilution(pickDilution(syncedDilution, candidate))}
              >
                {dilutionLabel(candidate)}
              </Chip>
            ))}
          </div>
          {hintMethod !== null && (
            <Text variant="bodySmall" muted>
              {t(METHOD_HINT_KEYS[hintMethod])}
            </Text>
          )}
          {dilutionLevel === "custom" && (
            <Input
              label={t("customDilutionLabel")}
              inputMode="decimal"
              value={customDilutionInput}
              onChange={(e) => setCustomDilutionInput(e.target.value)}
              error={customDilutionError}
              placeholder={t("customDilutionPlaceholder")}
            />
          )}
        </div>
      </div>

      {result && (
        <div className="flex flex-col gap-two border-t border-border pt-three">
          <ul className="flex flex-col gap-one">
            {result.lines.map((line) => {
              if (line.state === "excluded") {
                return null;
              }
              return (
                <li key={line.ingredientId} className="flex items-center justify-between gap-two">
                  <Text variant="body">{line.name}</Text>
                  <Text variant="body">
                    {lineAmount(line)}
                    {line.state === "unscaled" && (
                      <Text variant="bodySmall" as="span" muted className="ml-one">
                        {t("notScaled")}
                      </Text>
                    )}
                    {line.state === "uncategorized" && (
                      <Text variant="bodySmall" as="span" muted className="ml-one">
                        {t("uncategorized")}
                      </Text>
                    )}
                  </Text>
                </li>
              );
            })}
            {result.waterLine && (
              <li className="flex items-center justify-between gap-two">
                <Text variant="body">{t("water")}</Text>
                <Text variant="body">{result.waterLine.displayAmount}</Text>
              </li>
            )}
          </ul>

          {result.nothingToDiluteNote && (
            <Text variant="bodySmall" muted>
              {t("nothingToDiluteNote")}
            </Text>
          )}

          {result.totalDisplayAmount !== null && (
            <div className="flex items-center justify-between gap-two border-t border-border pt-two">
              <Text variant="label">{t("total")}</Text>
              <Text variant="label">{result.totalDisplayAmount}</Text>
            </div>
          )}
        </div>
      )}
    </Card>
  );
}
