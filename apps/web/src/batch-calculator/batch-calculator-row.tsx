"use client";

import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  BATCH_CALCULATOR_NAME_MAX_LENGTH,
  RECOGNIZED_UNITS,
  customIngredientTypes,
  hasAmountError,
  isIngredientCategory,
  type BatchCalculatorRow as Row,
  type BatchCalculatorRowChange,
  type IngredientCategory,
  type IngredientSearchResult,
  type RecognizedUnit,
} from "@bartendingapp/shared";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { useIngredientSearch } from "@/pantry/use-ingredient-search";

// One calculator row (spec 0113 AC-3, AC-4, AC-5, AC-8, AC-11): a name field
// that searches the catalog, an amount, a measure from the 23 database
// units, and, for a custom row, an optional type.

const SEARCH_DEBOUNCE_MS = 250;

function CloseIcon() {
  return (
    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

function Select({
  label,
  value,
  onChange,
  children,
}: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  const id = useId();
  return (
    <div className="flex flex-col gap-one">
      <label htmlFor={id} className="text-label font-medium text-text">
        {label}
      </label>
      <select
        id={id}
        value={value}
        onChange={(event) => onChange(event.target.value)}
        className="w-full rounded-small border border-border bg-surface-control px-two py-two text-body text-text"
      >
        {children}
      </select>
    </div>
  );
}

export interface BatchCalculatorRowProps {
  row: Row;
  /** 1 based, for labels like "Remove ingredient 2". */
  number: number;
  mocktailsOnly: boolean;
  /** Left out of the result in mocktails only mode (AC-11). */
  mocktailBlocked: boolean;
  onChange: (change: BatchCalculatorRowChange) => void;
  onNameChange: (name: string) => void;
  onPick: (ingredient: IngredientSearchResult) => void;
  onNameCommit: () => void;
  onRemove: () => void;
}

export function BatchCalculatorRow({
  row,
  number,
  mocktailsOnly,
  mocktailBlocked,
  onChange,
  onNameChange,
  onPick,
  onNameCommit,
  onRemove,
}: BatchCalculatorRowProps) {
  const t = useTranslations("batchCalculator");
  const listId = useId();
  const nameAreaRef = useRef<HTMLDivElement>(null);
  const [focused, setFocused] = useState(false);
  const [query, setQuery] = useState("");

  // Search waits 250 ms after the last keystroke, and only for a row you are
  // typing in that is not linked yet (AC-3).
  const searchText = focused && row.ingredientId === null ? row.name.trim() : "";
  useEffect(() => {
    const timeout = setTimeout(() => setQuery(searchText), SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [searchText]);
  const activeQuery = searchText === "" ? "" : query;
  const search = useIngredientSearch(activeQuery, { includeStaples: true });
  const results = search.data ?? [];
  const showResults = activeQuery !== "";

  const amountError = hasAmountError(row) ? t("amountError") : undefined;
  const types = customIngredientTypes(mocktailsOnly);
  const displayName = row.name.trim();

  return (
    <li className="flex flex-col gap-two rounded-medium border border-border-subtle bg-surface p-three">
      <div className="grid grid-cols-[1fr_1fr_auto] items-start gap-two sm:grid-cols-[minmax(0,1fr)_7rem_9rem_auto]">
        <div
          ref={nameAreaRef}
          className="relative col-span-2 sm:col-span-1"
          onBlur={(event) => {
            // Tabbing into the list moves focus there and must not close it.
            // A mouse or tap press keeps focus in the field instead (the
            // suggestion's onMouseDown), so the pick wins over the blur (AC-3).
            if (nameAreaRef.current?.contains(event.relatedTarget as Node | null)) return;
            setFocused(false);
            onNameCommit();
          }}
        >
          <Input
            label={t("nameLabel")}
            placeholder={t("namePlaceholder")}
            value={row.name}
            maxLength={BATCH_CALCULATOR_NAME_MAX_LENGTH}
            autoComplete="off"
            role="combobox"
            aria-expanded={showResults}
            aria-controls={listId}
            aria-autocomplete="list"
            onFocus={() => setFocused(true)}
            onChange={(event) => {
              // A pick keeps focus in the field, so typing again must reopen
              // the search without a blur and refocus first.
              setFocused(true);
              onNameChange(event.target.value);
            }}
            onKeyDown={(event) => {
              if (event.key === "Escape") setFocused(false);
            }}
          />
          {showResults && (
            <div
              id={listId}
              className="absolute inset-x-0 top-full z-10 mt-one flex max-h-72 flex-col overflow-y-auto rounded-medium border border-border-subtle bg-surface-elevated py-one shadow-lg"
            >
              {search.isPending ? (
                <div className="flex justify-center py-two">
                  <Spinner label={t("searching")} />
                </div>
              ) : results.length === 0 ? (
                <Text variant="bodySmall" muted className="px-three py-two" role="status">
                  {t("noMatches")}
                </Text>
              ) : (
                <ul role="listbox" aria-label={t("nameLabel")}>
                  {results.map((ingredient) => (
                    <li key={ingredient.id} role="option" aria-selected={false}>
                      <button
                        type="button"
                        className="block w-full px-three py-two text-left text-body text-text hover:bg-surface-selected focus-visible:bg-surface-selected focus-visible:outline-none"
                        // Keep focus in the name field so its blur can't close
                        // the list before the click lands. Safari never focuses
                        // a button on click, so the relatedTarget check alone
                        // would lose the pick there (AC-3).
                        onMouseDown={(event) => event.preventDefault()}
                        onClick={() => {
                          onPick(ingredient);
                          setFocused(false);
                        }}
                      >
                        {ingredient.name}
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}
        </div>

        <div className="col-start-1 row-start-2 sm:col-start-2 sm:row-start-1">
          <Input
            label={t("amountLabel")}
            placeholder={t("amountPlaceholder")}
            inputMode="text"
            autoComplete="off"
            value={row.amount}
            onChange={(event) => onChange({ amount: event.target.value })}
            error={amountError}
          />
        </div>
        <div className="col-span-2 col-start-2 row-start-2 sm:col-span-1 sm:col-start-3 sm:row-start-1">
          <Select
            label={t("measureLabel")}
            value={row.unit}
            onChange={(value) => onChange({ unit: value as RecognizedUnit })}
          >
            {RECOGNIZED_UNITS.map((unit) => (
              <option key={unit} value={unit}>
                {t(`units.${unit}`)}
              </option>
            ))}
          </Select>
        </div>

        <button
          type="button"
          onClick={onRemove}
          aria-label={
            displayName === ""
              ? t("removeEmptyRow", { number })
              : t("removeRow", { name: displayName })
          }
          className="col-start-3 row-start-1 mt-five inline-flex justify-self-end sm:col-start-4 p-two items-center justify-center self-start rounded-medium text-text-muted hover:bg-surface-selected hover:text-text"
        >
          <CloseIcon />
        </button>
      </div>

      <div className="flex flex-wrap items-center gap-two">
        {row.ingredientId === null ? (
          <div className="w-full sm:w-56">
            <Select
              label={t("typeLabel")}
              value={row.customCategory ?? ""}
              onChange={(value) =>
                onChange({ customCategory: isIngredientCategory(value) ? value : null })
              }
            >
              <option value="">{t("typeNone")}</option>
              {types.map((type: IngredientCategory) => (
                <option key={type} value={type}>
                  {t(`types.${type}`)}
                </option>
              ))}
              {/* A restored alcoholic type stays visible so the row note makes sense. */}
              {row.customCategory !== null && !types.includes(row.customCategory) && (
                <option value={row.customCategory}>{t(`types.${row.customCategory}`)}</option>
              )}
            </Select>
          </div>
        ) : (
          <span className="rounded-full bg-surface-selected px-two py-half text-body-small text-text-muted">
            {t("catalogBadge")}
          </span>
        )}
        {mocktailBlocked && (
          <Text variant="bodySmall" className="text-danger">
            {t("mocktailRowNote")}
          </Text>
        )}
      </div>
    </li>
  );
}
