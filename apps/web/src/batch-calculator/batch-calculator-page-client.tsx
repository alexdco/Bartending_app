"use client";

import { useEffect, useId, useMemo, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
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
  type BatchScope,
  type DilutionHintMethod,
  type DilutionLevel,
  type Locale,
} from "@bartendingapp/shared";
import { useMocktailsOnly } from "@/age-gate/age-gate-store";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { PantryShoppingSwitcher } from "@/pantry/pantry-shopping-switcher";
import { batchCopyText } from "@/recipes/batch-copy-text";
import { BatchResultLines } from "@/recipes/batch-result-lines";
import { BatchCalculatorRow } from "./batch-calculator-row";
import { batchCopyHeader } from "./batch-copy-header";
import { newRowId, useBatchCalculatorDraft } from "./use-batch-calculator-draft";
import { useIngredientCategories } from "./use-ingredient-categories";

// The standalone batch calculator page (spec 0113): rows on the left, the
// batch settings below them, and the live result beside them on wide
// screens. Works for guests; the draft lives on the device.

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

const BLOCK_KEYS = {
  servings: "hintServings",
  dilution: "hintDilution",
  partSize: "hintPartSize",
  rows: "hintRows",
} as const satisfies Record<BatchCalculatorBlock, string>;

const COPY_STATUS_MS = 2000;

type CopyStatus = "idle" | "copied" | "failed";

export function BatchCalculatorPageClient() {
  const t = useTranslations("batchCalculator");
  const { draft, update, clear } = useBatchCalculatorDraft();

  return (
    <div className="flex flex-col gap-four p-six">
      <BackButton />
      <div className="flex flex-wrap items-center gap-two">
        <Text variant="display" as="h1">
          {t("title")}
        </Text>
        <PantryShoppingSwitcher />
      </div>
      <Text variant="body" muted className="max-w-prose">
        {t("intro")}
      </Text>
      {draft === null ? (
        <div className="flex justify-center py-six">
          <Spinner label={t("title")} />
        </div>
      ) : (
        <Calculator draft={draft} update={update} clear={clear} />
      )}
    </div>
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
  const t = useTranslations("batchCalculator");
  const tBatch = useTranslations("batch");
  const tMethods = useTranslations("methods");
  const locale = useLocale() as Locale;
  const mocktailsOnly = useMocktailsOnly();
  const ingredientsId = useId();
  const settingsId = useId();
  const resultId = useId();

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

  const dilutionLabel = (level: DilutionLevel) => {
    if (level === "none") return tBatch("dilutionNone");
    if (level === "custom") return tBatch("dilutionCustom");
    return tBatch("percent", { value: Number(level) });
  };

  const servingsError =
    draft.servings !== "" && validateServings(draft.servings) === null
      ? tBatch("servingsError")
      : undefined;
  const customDilutionError =
    draft.dilutionLevel === "custom" &&
    draft.customDilution !== "" &&
    validateCustomDilutionPercent(draft.customDilution) === null
      ? tBatch("customDilutionError")
      : undefined;
  const usesParts = draftUsesParts(draft);
  const partSizeRange = PART_SIZE_RANGE[draft.partSize.unit];
  const partSizeError =
    usesParts && validatePartSize(draft.partSize.input, draft.partSize.unit) === null
      ? tBatch("partSizeError", {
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
    navigator.clipboard
      .writeText(batchCopyText(result, header, tBatch, locale))
      .then(() => setCopyStatus("copied"))
      .catch(() => setCopyStatus("failed"));
  }

  function handleClear() {
    if (window.confirm(t("clearConfirm"))) {
      clear();
    }
  }

  return (
    <div className="grid gap-four lg:grid-cols-[minmax(0,1fr)_24rem] lg:items-start">
      <div className="flex min-w-0 flex-col gap-four">
        <Card role="region" aria-labelledby={ingredientsId} className="flex flex-col gap-three">
          <div className="flex flex-wrap items-center justify-between gap-two">
            <Text variant="heading" as="h2" id={ingredientsId}>
              {t("ingredientsHeading")}
            </Text>
            <Button
              type="button"
              variant="secondary"
              className="whitespace-nowrap"
              onClick={handleClear}
            >
              {t("clearAll")}
            </Button>
          </div>
          <ul className="flex flex-col gap-two">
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
          </ul>
          <div className="flex flex-wrap items-center gap-two">
            <Button
              type="button"
              variant="secondary"
              disabled={!canAddRow(draft)}
              onClick={() => update((current) => addRow(current, newRowId()))}
            >
              {t("addIngredient")}
            </Button>
            {!canAddRow(draft) && (
              <Text variant="bodySmall" muted>
                {t("maxRows", { max: BATCH_CALCULATOR_MAX_ROWS })}
              </Text>
            )}
          </div>
        </Card>

        <Card role="region" aria-labelledby={settingsId} className="flex flex-col gap-three">
          <Text variant="heading" as="h2" id={settingsId}>
            {t("settingsHeading")}
          </Text>

          <Input
            label={tBatch("servings")}
            inputMode="numeric"
            value={draft.servings}
            onChange={(event) => {
              const servings = event.target.value;
              update((current) => ({ ...current, servings }));
            }}
            error={servingsError}
            placeholder={tBatch("servingsPlaceholder")}
          />

          <div className="flex flex-col gap-one">
            <Text variant="label">{tBatch("unit")}</Text>
            <div className="flex flex-wrap gap-one" role="group" aria-label={tBatch("unit")}>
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
            </div>
          </div>

          {usesParts && (
            <Input
              label={tBatch("partSize", { unit: draft.partSize.unit })}
              inputMode="decimal"
              value={draft.partSize.input}
              onChange={(event) => {
                const input = event.target.value;
                update((current) => ({ ...current, partSize: { ...current.partSize, input } }));
              }}
              error={partSizeError}
            />
          )}

          <div className="flex flex-col gap-one">
            <Text variant="label">{t("method")}</Text>
            <div className="flex flex-wrap gap-one" role="group" aria-label={t("method")}>
              <Chip
                selected={draft.method === null}
                onSelectedChange={() => update((current) => setDraftMethod(current, null))}
              >
                {t("methodNone")}
              </Chip>
              {RECIPE_METHODS.map((candidate) => (
                <Chip
                  key={candidate}
                  selected={draft.method === candidate}
                  onSelectedChange={() => update((current) => setDraftMethod(current, candidate))}
                >
                  {tMethods(candidate)}
                </Chip>
              ))}
            </div>
          </div>

          <div className="flex flex-col gap-one">
            <Text variant="label">{tBatch("dilution")}</Text>
            <div className="flex flex-wrap gap-one" role="group" aria-label={tBatch("dilution")}>
              {DILUTION_LEVELS.map((candidate) => (
                <Chip
                  key={candidate}
                  selected={draft.dilutionLevel === candidate}
                  onSelectedChange={() =>
                    update((current) => pickDraftDilution(current, candidate))
                  }
                >
                  {dilutionLabel(candidate)}
                </Chip>
              ))}
            </div>
            {hintMethod !== null && (
              <Text variant="bodySmall" muted>
                {tBatch(METHOD_HINT_KEYS[hintMethod])}
              </Text>
            )}
            {draft.dilutionLevel === "custom" && (
              <Input
                label={tBatch("customDilutionLabel")}
                inputMode="decimal"
                value={draft.customDilution}
                onChange={(event) => {
                  const customDilution = event.target.value;
                  update((current) => ({ ...current, customDilution }));
                }}
                error={customDilutionError}
                placeholder={tBatch("customDilutionPlaceholder")}
              />
            )}
          </div>

          <div className="flex flex-col gap-one">
            <Text variant="label">{tBatch("scope")}</Text>
            <div className="flex flex-wrap gap-one" role="group" aria-label={tBatch("scope")}>
              {batchCalculatorScopes(mocktailsOnly).map((candidate) => (
                <Chip
                  key={candidate}
                  selected={effectiveScope === candidate}
                  onSelectedChange={() => update((current) => setDraftScope(current, candidate))}
                >
                  {tBatch(SCOPE_KEYS[candidate])}
                </Chip>
              ))}
            </div>
          </div>

          {effectiveScope === "custom" && customRows.length > 0 && (
            <div className="flex flex-col gap-one">
              <Text variant="label">{tBatch("include")}</Text>
              <ul className="flex flex-wrap gap-one">
                {customRows.map((row) => (
                  <li key={row.rowId}>
                    <Chip
                      selected={!draft.customExcludedRowIds.includes(row.rowId)}
                      onSelectedChange={() =>
                        update((current) => toggleCustomRow(current, row.rowId))
                      }
                    >
                      {`${row.name.trim()} · ${row.amount.trim()} ${t(`units.${row.unit}`)}`}
                    </Chip>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </Card>
      </div>

      <Card
        role="region"
        aria-labelledby={resultId}
        className="flex flex-col gap-three lg:sticky lg:top-six"
      >
        <Text variant="heading" as="h2" id={resultId}>
          {t("resultHeading")}
        </Text>
        <div aria-live="polite">
          {result === null || block !== null ? (
            <Text
              variant="body"
              muted
              className="rounded-medium border border-dashed border-border p-four text-center"
            >
              {t(BLOCK_KEYS[block ?? "rows"])}
            </Text>
          ) : (
            <BatchResultLines result={result} />
          )}
        </div>
        <div className="flex flex-wrap items-center gap-two">
          <Button type="button" disabled={result === null} onClick={handleCopy}>
            {t("copy")}
          </Button>
          <Text variant="bodySmall" muted role="status">
            {copyStatus === "copied" ? t("copied") : copyStatus === "failed" ? t("copyFailed") : ""}
          </Text>
        </div>
      </Card>
    </div>
  );
}
