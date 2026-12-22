import { buildRecipeSlugPath, localizedPath } from "@bartendingapp/shared";
import type { SmokeLocale } from "./messages";

// Pinned from the live BartendingAppWeb catalog on 2026-12-20 (spec 0101).
// Campari is a Negroni ingredient, so one recipe and one bottle cover the
// read and the write paths.

export const SMOKE_RECIPE = {
  id: "b7e87815-6316-4b9e-988c-6b3d4dfb44fe",
  baseName: "Negroni",
  names: { en: "Negroni", es: "Negroni" },
} as const;

export const SMOKE_PANTRY_INGREDIENT = {
  id: "2104121e-8931-4cba-909c-fa525264de84",
  names: { en: "Campari", es: "Campari" },
} as const;

export const SMOKE_LIST_INGREDIENT = {
  id: "df0c113f-4caf-446c-ba68-904cd1026c31",
  names: { en: "Lime", es: "Lima" },
} as const;

export const SMOKE_SEARCH_QUERY = "Negroni";

/** The localized recipe path, built with the same helpers the app links with. */
export const smokeRecipePath = (locale: SmokeLocale): string =>
  localizedPath(
    locale,
    `/recipes/${buildRecipeSlugPath(SMOKE_RECIPE.id, SMOKE_RECIPE.names[locale], SMOKE_RECIPE.baseName)}`,
  );
