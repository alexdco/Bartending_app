import { useEffect, useMemo, useState } from "react";
import * as Clipboard from "expo-clipboard";
import { useTranslation } from "react-i18next";
import { Alert, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import {
  BATCH_CALCULATOR_MAX_ROWS,
  BATCH_UNITS,
  DILUTION_LEVELS,
  PART_SIZE_RANGE,
  RECIPE_METHODS,
  addRow,
  batchCalculatorScopes,
  batchUnitLabel,
  canAddRow,
  commitRowName,
  draftDilutionHint,
  draftUsesParts,
  editRowName,
  evaluateBatchCalculator,
  formatNumber,
  linkRowIngredient,
  pickDraftDilution,
  removeRow,
  setDraftMethod,
  setDraftScope,
  setDraftUnit,
  toBatchInputs,
  toggleCustomRow,
  updateRow,
  validateCustomDilutionPercent,
  validatePartSize,
  validateServings,
  type BatchCalculatorBlock,
  type BatchCalculatorDraft,
} from "@bartendingapp/shared";

import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";
import { dilutionLabel, METHOD_HINT_KEYS, SCOPE_KEYS } from "@/recipes/batch-labels";
import { batchCopyText } from "@/recipes/batch-line-text";
import { BatchResultLines } from "@/recipes/batch-result-lines";
import { BatchCalculatorRow } from "./batch-calculator-row";
import { batchCopyHeader } from "./batch-copy-header";
import { newRowId, useBatchCalculatorDraft } from "./use-batch-calculator-draft";
import { useIngredientCategories } from "./use-ingredient-categories";

// The standalone batch calculator (spec 0113), opened from the Menu tab's
// Plan group: rows, the batch settings, then the live result. Works for
// guests; the draft lives on the device.

const BLOCK_KEYS = {
  servings: "batchCalculator.hintServings",
  dilution: "batchCalculator.hintDilution",
  partSize: "batchCalculator.hintPartSize",
  rows: "batchCalculator.hintRows",
} as const satisfies Record<BatchCalculatorBlock, string>;

const COPY_STATUS_MS = 2000;

type CopyStatus = "idle" | "copied" | "failed";

export function BatchCalculatorScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const { draft, update, clear } = useBatchCalculatorDraft();

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView keyboardShouldPersistTaps="handled" contentContainerStyle={styles.content}>
        <View style={styles.header}>
          <BackButton />
          <Text variant="display" accessibilityRole="header">
            {t("batchCalculator.title")}
          </Text>
          <Text variant="body" muted>
            {t("batchCalculator.intro")}
          </Text>
        </View>
        {draft === null ? (
          <View style={styles.centered}>
            <Spinner label={t("batchCalculator.title")} />
          </View>
        ) : (
          <Calculator draft={draft} update={update} clear={clear} />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function Calculator({
  draft,
  update,
  clear,
}: {
  draft: BatchCalculatorDraft;
  update: (change: (current: BatchCalculatorDraft) => BatchCalculatorDraft) => void;
  clear: () => void;
}) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const mocktailsOnly = useMocktailsOnly();

  const linkedIds = draft.rows.flatMap((row) =>
    row.ingredientId === null ? [] : [row.ingredientId],
  );
  const categories = useIngredientCategories(linkedIds);

  const evaluation = useMemo(
    () => evaluateBatchCalculator(draft, categories, { mocktailsOnly, locale }),
    [draft, categories, mocktailsOnly, locale],
  );
  const { result, block, mocktailBlockedRowIds } = evaluation;

  // Under the custom scope, every complete row gets its own checkbox (AC-9).
  const customRows = useMemo(() => {
    const ids = new Set(
      toBatchInputs(draft.rows, categories, mocktailsOnly).inputs.map(
        (input) => input.ingredientId,
      ),
    );
    return draft.rows.filter((row) => ids.has(row.rowId));
  }, [draft.rows, categories, mocktailsOnly]);

  const servingsError =
    draft.servings !== "" && validateServings(draft.servings) === null
      ? t("batch.servingsError")
      : undefined;
  const customDilutionError =
    draft.dilutionLevel === "custom" &&
    draft.customDilution !== "" &&
    validateCustomDilutionPercent(draft.customDilution) === null
      ? t("batch.customDilutionError")
      : undefined;
  const usesParts = draftUsesParts(draft);
  const partSizeRange = PART_SIZE_RANGE[draft.partSize.unit];
  const partSizeError =
    usesParts && validatePartSize(draft.partSize.input, draft.partSize.unit) === null
      ? t("batch.partSizeError", {
          min: formatNumber(partSizeRange.min, locale, 2),
          max: formatNumber(partSizeRange.max, locale, 2),
          unit: draft.partSize.unit,
        })
      : undefined;
  const hintMethod = draftDilutionHint(draft);
  const effectiveScope = evaluation.scope;

  const [copyStatus, setCopyStatus] = useState<CopyStatus>("idle");
  useEffect(() => {
    if (copyStatus === "idle") return;
    const timeout = setTimeout(() => setCopyStatus("idle"), COPY_STATUS_MS);
    return () => clearTimeout(timeout);
  }, [copyStatus]);

  function handleCopy() {
    if (result === null || evaluation.servings === null) return;
    const header = batchCopyHeader(t, evaluation.servings, evaluation.dilutionPercent, locale);
    Clipboard.setStringAsync(batchCopyText(result, header, t, locale))
      .then(() => setCopyStatus("copied"))
      .catch(() => setCopyStatus("failed"));
  }

  function handleClear() {
    Alert.alert(t("batchCalculator.clearAll"), t("batchCalculator.clearConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      { text: t("batchCalculator.clearAll"), style: "destructive", onPress: clear },
    ]);
  }

  return (
    <View style={styles.sections}>
      <Card style={styles.card}>
        <View style={styles.cardHeader}>
          <Text variant="heading" accessibilityRole="header" style={styles.flex}>
            {t("batchCalculator.ingredientsHeading")}
          </Text>
          <Button variant="secondary" onPress={handleClear}>
            {t("batchCalculator.clearAll")}
          </Button>
        </View>
        {draft.rows.map((row, index) => (
          <BatchCalculatorRow
            key={row.rowId}
            row={row}
            number={index + 1}
            mocktailsOnly={mocktailsOnly}
            mocktailBlocked={mocktailBlockedRowIds.has(row.rowId)}
            onChange={(change) => update((current) => updateRow(current, row.rowId, change))}
            onNameChange={(name) => update((current) => editRowName(current, row.rowId, name))}
            onPick={(ingredient) =>
              update((current) => linkRowIngredient(current, row.rowId, ingredient))
            }
            onNameCommit={() => update((current) => commitRowName(current, row.rowId))}
            onRemove={() => update((current) => removeRow(current, row.rowId, newRowId()))}
          />
        ))}
        <Button
          variant="secondary"
          disabled={!canAddRow(draft)}
          onPress={() => update((current) => addRow(current, newRowId()))}
        >
          {t("batchCalculator.addIngredient")}
        </Button>
        {!canAddRow(draft) && (
          <Text variant="bodySmall" muted>
            {t("batchCalculator.maxRows", { max: BATCH_CALCULATOR_MAX_ROWS })}
          </Text>
        )}
      </Card>

      <Card style={styles.card}>
        <Text variant="heading" accessibilityRole="header">
          {t("batchCalculator.settingsHeading")}
        </Text>

        <Input
          label={t("batch.servings")}
          keyboardType="numeric"
          value={draft.servings}
          onChangeText={(servings) => update((current) => ({ ...current, servings }))}
          error={servingsError}
          placeholder={t("batch.servingsPlaceholder")}
        />

        <View style={styles.group}>
          <Text variant="label">{t("batch.unit")}</Text>
          <View style={styles.chipRow}>
            {BATCH_UNITS.map((candidate) => (
              <Chip
                key={candidate}
                selected={draft.unit === candidate}
                onSelectedChange={() =>
                  update((current) => setDraftUnit(current, candidate, locale))
                }
              >
                {batchUnitLabel(candidate, locale)}
              </Chip>
            ))}
          </View>
        </View>

        {usesParts && (
          <Input
            label={t("batch.partSize", { unit: draft.partSize.unit })}
            keyboardType="decimal-pad"
            value={draft.partSize.input}
            onChangeText={(input) =>
              update((current) => ({ ...current, partSize: { ...current.partSize, input } }))
            }
            error={partSizeError}
          />
        )}

        <View style={styles.group}>
          <Text variant="label">{t("batchCalculator.method")}</Text>
          <View style={styles.chipRow}>
            <Chip
              selected={draft.method === null}
              onSelectedChange={() => update((current) => setDraftMethod(current, null))}
            >
              {t("batchCalculator.methodNone")}
            </Chip>
            {RECIPE_METHODS.map((candidate) => (
              <Chip
                key={candidate}
                selected={draft.method === candidate}
                onSelectedChange={() => update((current) => setDraftMethod(current, candidate))}
              >
                {t(`methods.${candidate}`)}
              </Chip>
            ))}
          </View>
        </View>

        <View style={styles.group}>
          <Text variant="label">{t("batch.dilution")}</Text>
          <View style={styles.chipRow}>
            {DILUTION_LEVELS.map((candidate) => (
              <Chip
                key={candidate}
                selected={draft.dilutionLevel === candidate}
                onSelectedChange={() => update((current) => pickDraftDilution(current, candidate))}
              >
                {dilutionLabel(t, candidate)}
              </Chip>
            ))}
          </View>
          {hintMethod !== null && (
            <Text variant="bodySmall" muted>
              {t(METHOD_HINT_KEYS[hintMethod])}
            </Text>
          )}
          {draft.dilutionLevel === "custom" && (
            <Input
              label={t("batch.customDilutionLabel")}
              keyboardType="decimal-pad"
              value={draft.customDilution}
              onChangeText={(customDilution) =>
                update((current) => ({ ...current, customDilution }))
              }
              error={customDilutionError}
              placeholder={t("batch.customDilutionPlaceholder")}
            />
          )}
        </View>

        <View style={styles.group}>
          <Text variant="label">{t("batch.scope")}</Text>
          <View style={styles.chipRow}>
            {batchCalculatorScopes(mocktailsOnly).map((candidate) => (
              <Chip
                key={candidate}
                selected={effectiveScope === candidate}
                onSelectedChange={() => update((current) => setDraftScope(current, candidate))}
              >
                {t(SCOPE_KEYS[candidate])}
              </Chip>
            ))}
          </View>
        </View>

        {effectiveScope === "custom" && customRows.length > 0 && (
          <View style={styles.group}>
            <Text variant="label">{t("batch.include")}</Text>
            <View style={styles.chipRow}>
              {customRows.map((row) => (
                <Chip
                  key={row.rowId}
                  selected={!draft.customExcludedRowIds.includes(row.rowId)}
                  onSelectedChange={() => update((current) => toggleCustomRow(current, row.rowId))}
                >
                  {`${row.name.trim()} · ${row.amount.trim()} ${t(`batchCalculator.units.${row.unit}`)}`}
                </Chip>
              ))}
            </View>
          </View>
        )}
      </Card>

      <Card style={styles.card}>
        <Text variant="heading" accessibilityRole="header">
          {t("batchCalculator.resultHeading")}
        </Text>
        <View accessibilityLiveRegion="polite">
          {result === null || block !== null ? (
            <View style={[styles.hint, { borderColor: theme.border }]}>
              <Text variant="body" muted style={styles.hintText}>
                {t(BLOCK_KEYS[block ?? "rows"])}
              </Text>
            </View>
          ) : (
            <BatchResultLines result={result} />
          )}
        </View>
        <Button disabled={result === null} onPress={handleCopy}>
          {t("batchCalculator.copy")}
        </Button>
        {copyStatus !== "idle" && (
          <Text variant="bodySmall" muted accessibilityLiveRegion="polite">
            {copyStatus === "copied"
              ? t("batchCalculator.copied")
              : t("batchCalculator.copyFailed")}
          </Text>
        )}
      </Card>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    padding: Spacing.four,
    gap: Spacing.four,
  },
  header: {
    gap: Spacing.three,
  },
  centered: {
    alignItems: "center",
    paddingVertical: Spacing.six,
  },
  sections: {
    gap: Spacing.four,
  },
  card: {
    gap: Spacing.three,
  },
  cardHeader: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  flex: {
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
  hint: {
    borderWidth: 1,
    borderStyle: "dashed",
    borderRadius: Radii.medium,
    padding: Spacing.four,
  },
  hintText: {
    textAlign: "center",
  },
});
