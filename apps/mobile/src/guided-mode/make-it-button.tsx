import { useCallback, useMemo, useState } from "react";
import { StyleSheet } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  guidedQuery,
  guidedSourceFromRecipe,
  guidedSourceFromVersion,
  resolveGuidedResume,
  type ConvertibleUnit,
  type GuidedRecipeInput,
  type GuidedVersionInput,
  type MocktailPicks,
  type MocktailVersion,
} from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { useActiveLocale } from "@/i18n";
import { loadGuidedResume } from "./guided-resume-storage";
import { useGuidedPlan } from "./use-guided-plan";
import { GUIDED_TARGET } from "./guided-views";

export interface MakeItButtonProps {
  /** What guided mode reads of the recipe, to find a saved place (AC-12). */
  readonly recipe: GuidedRecipeInput;
  /** The screen's single serving toggle unit, at render (and so at tap) time. */
  readonly unit: ConvertibleUnit;
  /** The batch panel's valid servings, or null when it holds none. */
  readonly servings: number | null;
  /** The spec 0083 version selected on the screen, or null for the original. */
  readonly version: GuidedVersionInput | null;
  /** The spec 0076 mocktail version on screen, or null when the switch is off. */
  readonly mocktail: MocktailVersion | null;
  readonly picks: MocktailPicks;
}

const NO_PICKS: MocktailPicks = {};

/**
 * "Make it step by step" (spec 0103 AC-1), matching web's make-it-button.tsx:
 * opens the `recipe/[id]/make` stack screen carrying what the screen shows,
 * directly above the ingredient list. When the device holds a matching saved
 * place on a step, it reads "Continue making (step n)" instead; that is read
 * again whenever the screen comes back into focus.
 */
export function MakeItButton({
  recipe,
  unit,
  servings,
  version,
  mocktail,
  picks,
}: MakeItButtonProps) {
  const { t } = useTranslation();
  const router = useRouter();
  const locale = useActiveLocale();
  const scaled = servings !== null && servings > 1 ? servings : 1;
  const mocktailOn = version === null && mocktail !== null;
  const carriedPicks = mocktailOn ? picks : NO_PICKS;

  const source = useMemo(
    () =>
      version
        ? guidedSourceFromVersion(version, recipe, locale)
        : guidedSourceFromRecipe(recipe, locale, mocktailOn ? mocktail : null),
    [version, recipe, locale, mocktailOn, mocktail],
  );
  const { steps, resumeKey, fingerprint } = useGuidedPlan(source, {
    resumeId: recipe.id,
    mocktail: mocktailOn,
    servings: scaled,
    picks: carriedPicks,
  });

  // A place saved on the checklist resumes its checks but names no step.
  const [resumeStep, setResumeStep] = useState<number | null>(null);
  useFocusEffect(
    useCallback(() => {
      let cancelled = false;
      void loadGuidedResume(resumeKey).then((entry) => {
        if (cancelled) return;
        const outcome = resolveGuidedResume(entry, fingerprint, steps.length);
        setResumeStep(
          outcome.kind === "resume" && outcome.stepIndex >= 1 ? outcome.stepIndex : null,
        );
      });
      return () => {
        cancelled = true;
      };
    }, [resumeKey, fingerprint, steps.length]),
  );

  const open = () =>
    router.push({
      pathname: "/recipe/[id]/make",
      params: {
        id: recipe.id,
        ...guidedQuery({
          unit,
          servings,
          versionId: version?.id ?? null,
          mocktail: mocktailOn,
          picks: carriedPicks,
        }),
      },
    });

  return (
    <Button onPress={open} style={styles.button}>
      {resumeStep === null
        ? t("guidedMode.makeItButton")
        : t("guidedMode.continueMaking", { step: resumeStep })}
    </Button>
  );
}

const styles = StyleSheet.create({
  button: {
    minHeight: GUIDED_TARGET,
  },
});
