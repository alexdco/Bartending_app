import { createContext, useContext, useEffect, useMemo, type ReactNode } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import {
  diffVersionLines,
  parseVersionQuery,
  selectVersion,
  versionLineToDetail,
  type RecipeIngredientDetail,
  type RecipeVersion,
  type VersionDiff,
} from "@bartendingapp/shared";

import { useMocktail } from "@/recipes/mocktail-context";
import { useIsOnline } from "@/offline/online-status";
import { useRecipeVersions } from "./use-recipe-versions";

// Spec 0083 AC-6: the recipe screen's version selection, matching web's
// recipe-version-context.tsx. The selection is the `version` route param,
// updated with router.setParams (no new history entry, no remount). An
// unknown, foreign, or hidden id selects Original.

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

/** The recipe screen's version state, or null outside a `RecipeVersionProvider`. */
export function useRecipeVersionSelection(): RecipeVersionState | null {
  return useContext(RecipeVersionContext);
}

export interface RecipeVersionProviderProps {
  recipeId: string;
  /** The original's lines, as the screen shows them. */
  ingredients: readonly RecipeIngredientDetail[];
  children: ReactNode;
}

export function RecipeVersionProvider({
  recipeId,
  ingredients,
  children,
}: RecipeVersionProviderProps) {
  const router = useRouter();
  const { version } = useLocalSearchParams<{ version?: string | string[] }>();
  const selectedId = parseVersionQuery(version);
  const mocktail = useMocktail();
  const query = useRecipeVersions(recipeId);
  // Spec 0114 AC-8: offline the version picker is hidden and the base recipe shows.
  const online = useIsOnline();

  const versions = useMemo(() => query.data ?? [], [query.data]);
  const selected = online ? selectVersion(query.data, selectedId) : null;
  const selectedLines = useMemo(
    () => (selected ? selected.lines.map(versionLineToDetail) : null),
    [selected],
  );
  const diff = useMemo(
    () => (selected ? diffVersionLines(ingredients, selected.lines) : null),
    [ingredients, selected],
  );

  // AC-7: a version shown (also one opened with `mocktail=1&version=`) turns
  // the mocktail view off.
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
      select: (id) => router.setParams({ version: id ?? undefined }),
    }),
    [query, versions, selected, selectedLines, diff, router],
  );

  return <RecipeVersionContext.Provider value={value}>{children}</RecipeVersionContext.Provider>;
}
