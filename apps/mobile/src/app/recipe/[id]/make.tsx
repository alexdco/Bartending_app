import { useMemo } from "react";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { parseGuidedParams } from "@bartendingapp/shared";

import { GuidedModeScreen } from "@/guided-mode/guided-mode-screen";
import { useGuidedRecipe } from "@/guided-mode/use-guided-recipe";

// Spec 0103: guided make it mode for a catalog recipe, a version of it, or
// its mocktail. The params are the recipe screen's at tap time (AC-1).
export default function RecipeGuidedModeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id, unit, servings, version, mocktail, picks } = useLocalSearchParams<{
    id: string;
    unit?: string;
    servings?: string;
    version?: string;
    mocktail?: string;
    picks?: string;
  }>();
  // Parsed once per param change, so the guided load and its steps stay stable.
  const params = useMemo(
    () => parseGuidedParams({ unit, servings, version, mocktail, picks }),
    [unit, servings, version, mocktail, picks],
  );
  const load = useGuidedRecipe(id, params);

  return (
    <GuidedModeScreen
      load={load}
      resumeId={id}
      params={params}
      wayBack={{
        // AC-3: with nothing behind, the recipe screen with its switches put back.
        fallback: () =>
          router.replace({
            pathname: "/recipe/[id]",
            params: {
              id,
              ...(params.versionId ? { version: params.versionId } : {}),
              ...(params.mocktail ? { mocktail: "1" } : {}),
            },
          }),
        backLabel: t("guidedMode.backToRecipe"),
        notFoundLabel: t("guidedMode.notFoundLink"),
      }}
    />
  );
}
