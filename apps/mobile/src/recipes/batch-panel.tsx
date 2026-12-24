import { useMemo, useState } from "react";
import { useTranslation } from "react-i18next";
import { StyleSheet, View } from "react-native";

import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { Input } from "@/components/input";
import { Text } from "@/components/text";
import { BatchResultLines } from "@/recipes/batch-result-lines";
import { Spacing } from "@/constants/theme";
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
  isSupportedLocale,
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
   * The servings text, when the screen holds it so guided mode can read it at
   * tap time (spec 0103 AC-1). Left out, the panel keeps its own.
   */
  servingsInput?: string;
  onServingsInputChange?: (value: string) => void;
}

const SCOPE_LABELS: Record<BatchScope, string> = {
  everything: "Everything",
  alcohol_only: "Alcohol only",
  except_citrus: "Everything except citrus",
  custom: "Custom selection",
};

const DILUTION_LABELS: Record<DilutionLevel, string> = {
  none: "None",
  "15": "15%",
  "20": "20%",
  "25": "25%",
  custom: "Custom",
};

const METHOD_HINT_KEYS = {
  stir: "batch.methodHintStir",
  shake: "batch.methodHintShake",
  build: "batch.methodHintBuild",
  blend: "batch.methodHintBlend",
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
  const { t, i18n } = useTranslation();
  const locale = isSupportedLocale(i18n.language) ? i18n.language : "en";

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
  const servingsError =
    servingsInput !== "" && servings === null ? t("batch.servingsError") : undefined;

  const customDilutionPercent =
    customDilutionInput === "" ? null : validateCustomDilutionPercent(customDilutionInput);
  const customDilutionError =
    dilutionLevel === "custom" && customDilutionInput !== "" && customDilutionPercent === null
      ? t("batch.customDilutionError")
      : undefined;

  const partSizeValue = hasParts ? validatePartSize(partSize.input, partSize.unit) : null;
  const partSizeRange = PART_SIZE_RANGE[partSize.unit];
  // Limits go in as formatted strings: i18next does not localize a plain
  // number argument (spec 0055 AC-12).
  const partSizeError =
    hasParts && partSizeValue === null
      ? t("batch.partSizeError", {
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
    <Card style={styles.card}>
      <Text variant="heading">Batch this recipe</Text>

      <Input
        label="Servings"
        keyboardType="numeric"
        value={servingsInput}
        onChangeText={setServingsInput}
        error={servingsError}
        placeholder="e.g. 50"
      />

      <View style={styles.group}>
        <Text variant="label">Scope</Text>
        <View style={styles.chipRow}>
          {BATCH_SCOPES.map((candidate) => (
            <Chip
              key={candidate}
              selected={scope === candidate}
              onSelectedChange={() => handleScopeChange(candidate)}
            >
              {SCOPE_LABELS[candidate]}
            </Chip>
          ))}
        </View>
      </View>

      {scope === "custom" && (
        <View style={styles.group}>
          <Text variant="label">Include</Text>
          {ingredients.filter(isBatchableIngredient).map((ingredient) => (
            <Chip
              key={mocktailLineKey(ingredient)}
              selected={customSelectedIds.has(mocktailLineKey(ingredient))}
              onSelectedChange={() => toggleCustomIngredient(mocktailLineKey(ingredient))}
            >
              {ingredient.name}
            </Chip>
          ))}
        </View>
      )}

      <View style={styles.group}>
        <Text variant="label">Unit</Text>
        <View style={styles.chipRow}>
          {BATCH_UNITS.map((candidate) => (
            <Chip
              key={candidate}
              selected={unit === candidate}
              onSelectedChange={() => onUnitChange(candidate)}
            >
              {batchUnitLabel(candidate, locale)}
            </Chip>
          ))}
        </View>
      </View>

      {hasParts && (
        <Input
          label={`Size of 1 part (${partSize.unit})`}
          keyboardType="decimal-pad"
          value={partSize.input}
          onChangeText={(input) => setPartSize({ input, unit: partSize.unit })}
          error={partSizeError}
        />
      )}

      <View style={styles.group}>
        <Text variant="label">Dilution</Text>
        <View style={styles.chipRow}>
          {DILUTION_LEVELS.map((candidate) => (
            <Chip
              key={candidate}
              selected={dilutionLevel === candidate}
              onSelectedChange={() => setDilution(pickDilution(syncedDilution, candidate))}
            >
              {DILUTION_LABELS[candidate]}
            </Chip>
          ))}
        </View>
        {hintMethod !== null && (
          <Text variant="bodySmall" muted>
            {t(METHOD_HINT_KEYS[hintMethod])}
          </Text>
        )}
        {dilutionLevel === "custom" && (
          <Input
            label="Custom dilution percent"
            keyboardType="decimal-pad"
            value={customDilutionInput}
            onChangeText={setCustomDilutionInput}
            error={customDilutionError}
            placeholder="e.g. 18"
          />
        )}
      </View>

      {result && <BatchResultLines result={result} />}
    </Card>
  );
}

const styles = StyleSheet.create({
  card: {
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
});
