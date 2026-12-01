"use client";

import { useEffect, useId, useState } from "react";
import { useTranslations } from "next-intl";
import type { ShelfScanMapping } from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { useIngredientSearch } from "./use-ingredient-search";

const DEBOUNCE_MS = 300;

export interface ShelfScanUnmatchedRowProps {
  /** The label text the model read; the search starts from it. */
  readonly seen: string;
  readonly disabled: boolean;
  readonly onMap: (ingredient: ShelfScanMapping) => void;
}

/**
 * Spec 0074 AC-5: a bottle that matched nothing, with the pantry's ingredient
 * search prefilled with its label text. Picking a result maps the row; leaving
 * it alone skips the bottle.
 */
export function ShelfScanUnmatchedRow({ seen, disabled, onMap }: ShelfScanUnmatchedRowProps) {
  const t = useTranslations("pantry.scan");
  const tPantry = useTranslations("pantry");
  const labelId = useId();
  const [inputValue, setInputValue] = useState(seen);
  const [query, setQuery] = useState(seen.trim());

  useEffect(() => {
    const timeout = setTimeout(() => setQuery(inputValue.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [inputValue]);

  const search = useIngredientSearch(query);
  const results = search.data ?? [];

  return (
    <li className="flex flex-col gap-two rounded-medium border border-dashed border-border px-three py-two">
      <Text variant="body" as="span" id={labelId}>
        {t("notInCatalog", { label: seen })}
      </Text>
      <Input
        type="search"
        label={t("unmatchedSearchLabel")}
        value={inputValue}
        onChange={(event) => setInputValue(event.target.value)}
        disabled={disabled}
      />
      {query !== "" &&
        (search.isPending ? (
          <Spinner label={tPantry("searchingIngredients")} />
        ) : results.length === 0 ? (
          <Text variant="bodySmall" muted role="status">
            {t("unmatchedNoResults")}
          </Text>
        ) : (
          <ul className="flex flex-wrap gap-one" aria-labelledby={labelId}>
            {results.map((ingredient) => (
              <li key={ingredient.id}>
                <Button
                  type="button"
                  variant="secondary"
                  disabled={disabled}
                  onClick={() => onMap({ ingredientId: ingredient.id, name: ingredient.name })}
                >
                  {ingredient.name}
                </Button>
              </li>
            ))}
          </ul>
        ))}
    </li>
  );
}
