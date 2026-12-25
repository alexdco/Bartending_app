"use client";

import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from "react";
import {
  diffVersionLines,
  selectVersion,
  versionLineToDetail,
  type RecipeIngredientDetail,
  type RecipeVersion,
  type VersionDiff,
} from "@bartendingapp/shared";
import { usePathname, useRouter } from "@/i18n/navigation";
import { useMocktail } from "@/recipes/mocktail-context";
import { VERSION_QUERY } from "./version-query";
import { useRecipeVersions } from "./use-recipe-versions";

// Spec 0083 AC-6: the recipe page's version selection. It starts from the
// request's `?version` (the server never renders a version: it shows the
// original until the versions load on the client) and keeps the URL in step
// with router.replace. An unknown, foreign, or hidden id selects Original.

export interface RecipeVersionState {
  readonly status: "loading" | "error" | "ready";
  readonly versions: readonly RecipeVersion[];
  retry: () => void;
  /** The selected version, or null for Original. */
  readonly selected: RecipeVersion | null;
  /** The selected version's lines in the recipe line shape (AC-7), or null. */
  readonly selectedLines: readonly RecipeIngredientDetail[] | null;
  /** AC-6 marks against the original, or null. */
  readonly diff: VersionDiff | null;
  select: (id: string | null) => void;
}

const RecipeVersionContext = createContext<RecipeVersionState | null>(null);

/** The recipe page's version state, or null outside a `RecipeVersionProvider`. */
export function useRecipeVersionSelection(): RecipeVersionState | null {
  return useContext(RecipeVersionContext);
}

export interface RecipeVersionProviderProps {
  recipeId: string;
  /** The original's lines, as the page shows them. */
  ingredients: readonly RecipeIngredientDetail[];
  /** `?version` on the request. */
  initialVersionId: string | null;
  children: ReactNode;
}

export function RecipeVersionProvider({
  recipeId,
  ingredients,
  initialVersionId,
  children,
}: RecipeVersionProviderProps) {
  const router = useRouter();
  const pathname = usePathname();
  const mocktail = useMocktail();
  const query = useRecipeVersions(recipeId);
  const [selectedId, setSelectedId] = useState<string | null>(initialVersionId);

  const versions = useMemo(() => query.data ?? [], [query.data]);
  const selected = selectVersion(query.data, selectedId);
  const selectedLines = useMemo(
    () => (selected ? selected.lines.map(versionLineToDetail) : null),
    [selected],
  );
  const diff = useMemo(
    () => (selected ? diffVersionLines(ingredients, selected.lines) : null),
    [ingredients, selected],
  );

  // AC-7: a version shown (also one opened with `?mocktail=1&version=`)
  // turns the mocktail view off.
  const mocktailOn = mocktail?.enabled === true;
  const turnOffMocktail = mocktail?.turnOff;
  useEffect(() => {
    if (selected && mocktailOn) {
      turnOffMocktail?.();
    }
  }, [selected, mocktailOn, turnOffMocktail]);

  const value = useMemo<RecipeVersionState>(
    () => ({
      status: query.isError && !query.data ? "error" : query.data ? "ready" : "loading",
      versions,
      retry: () => void query.refetch(),
      selected,
      selectedLines,
      diff,
      select: (id) => {
        setSelectedId(id);
        // No new history entry and no scroll; only `version` is kept.
        router.replace(id ? { pathname, query: { [VERSION_QUERY]: id } } : pathname, {
          scroll: false,
        });
      },
    }),
    [query, versions, selected, selectedLines, diff, router, pathname],
  );

  return <RecipeVersionContext.Provider value={value}>{children}</RecipeVersionContext.Provider>;
}
