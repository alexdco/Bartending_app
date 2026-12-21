"use client";

import { useId, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { Input } from "@/components/input";
import { Text } from "@/components/text";
import { BatchResultLines } from "./batch-result-lines";
import {
  BATCH_SCOPES,
  BATCH_UNITS,
  DEFAULT_PART_SIZE,
  DILUTION_LEVELS,
  PART_SIZE_RANGE,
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
  mocktailLineKey,
  partSizeInputForUnit,
  partSizeUnitFor,
  validateCustomDilutionPercent,
  validatePartSize,
  validateServings,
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
  /** The recipe lines, or the mocktail lines while that switch is on (spec 0076 AC-10). */
  ingredients: readonly RecipeIngredientDetail[];
  /** Follows the single serving toggle until the bartender picks one (spec 0035 AC-6). */
  unit: BatchUnit;
  onUnitChange: (unit: BatchUnit) => void;
  /**
   * The servings text, when the page holds it so guided mode can read it at
   * tap time (spec 0103 AC-1). Left out, the panel keeps its own.
   */
  servingsInput?: string;
  onServingsInputChange?: (value: string) => void;
}

const SCOPE_KEYS = {
  everything: "scopeEverything",
  alcohol_only: "scopeAlcoholOnly",
  except_citrus: "scopeExceptCitrus",
  custom: "scopeCustom",
} as const satisfies Record<BatchScope, string>;

const METHOD_HINT_KEYS = {
  stir: "methodHintStir",
  shake: "methodHintShake",
  build: "methodHintBuild",
  blend: "methodHintBlend",
} as const satisfies Record<DilutionHintMethod, string>;

export function BatchPanel({
  recipeId,
  method,
  ingredients,
  unit,
  onUnitChange,
  servingsInput: heldServingsInput,
  onServingsInputChange,
}: BatchPanelProps) {
  const t = useTranslations("batch");
  const locale = useLocale() as Locale;
  const titleId = useId();

  const dilutionLabel = (level: DilutionLevel) => {
    if (level === "none") return t("dilutionNone");
    if (level === "custom") return t("dilutionCustom");
    return t("percent", { value: Number(level) });
  };

  const [ownServingsInput, setOwnServingsInput] = useState("");
  const servingsInput = heldServingsInput ?? ownServingsInput;
  const setServingsInput = onServingsInputChange ?? setOwnServingsInput;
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
    () => new Set(ingredients.map(mocktailLineKey)),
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
    // Lines are identified by line, never by ingredient: two mocktail lines
    // can swap to the same ingredient (spec 0076 AC-9), so the line key is
    // the batch id, the custom selection key, and the React key.
    return computeBatch(
      ingredients.map((i) => ({
        ingredientId: mocktailLineKey(i),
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
      setCustomSelectedIds(new Set(ingredients.map(mocktailLineKey)));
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
    // Spec 0101: a named region, so screen readers and the smoke tests find
    // the panel by its heading.
    <Card
      role="region"
      aria-labelledby={titleId}
      className={`flex flex-col gap-three ${result ? "" : "print:hidden"}`}
    >
      <Text variant="heading" as="h2" id={titleId}>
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
                <li key={mocktailLineKey(ingredient)}>
                  <Chip
                    selected={customSelectedIds.has(mocktailLineKey(ingredient))}
                    onSelectedChange={() => toggleCustomIngredient(mocktailLineKey(ingredient))}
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

      {result && <BatchResultLines result={result} />}
    </Card>
  );
}
