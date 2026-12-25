"use client";

import { useMemo, useSyncExternalStore } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  guidedQuery,
  guidedSourceFromRecipe,
  guidedSourceFromVersion,
  resolveGuidedResume,
  type ConvertibleUnit,
  type GuidedRecipeInput,
  type GuidedVersionInput,
  type Locale,
  type MocktailPicks,
  type MocktailVersion,
} from "@bartendingapp/shared";
import { LinkButton } from "@/components/link-button";
import { loadGuidedResume } from "./guided-resume-storage";
import { useGuidedPlan } from "./use-guided-plan";

export interface MakeItButtonProps {
  /** What guided mode reads of the recipe, to find a saved place (AC-12). */
  readonly recipe: GuidedRecipeInput;
  /** The recipe's canonical slug path. */
  readonly slugPath: string;
  /** The page's single serving toggle unit, at render (and so at tap) time. */
  readonly unit: ConvertibleUnit;
  /** The batch panel's valid servings, or null when it holds none. */
  readonly servings: number | null;
  /** The spec 0083 version selected on the page, or null for the original. */
  readonly version: GuidedVersionInput | null;
  /** The spec 0076 mocktail version on screen, or null when the switch is off. */
  readonly mocktail: MocktailVersion | null;
  readonly picks: MocktailPicks;
}

const NO_PICKS: MocktailPicks = {};

const noSubscription = () => () => {};
const noSavedStep = () => null;

/** The saved step to name, or null. A place saved on the checklist resumes its checks but names no step. */
function savedStep(key: string, fingerprint: string, stepCount: number): number | null {
  const outcome = resolveGuidedResume(loadGuidedResume(key), fingerprint, stepCount);
  return outcome.kind === "resume" && outcome.stepIndex >= 1 ? outcome.stepIndex : null;
}

/**
 * "Make it step by step" (spec 0103 AC-1): opens guided mode carrying what
 * the page shows, directly above the ingredient list. When this tab holds a
 * matching saved place, it reads "Continue making (step n)" instead; that is
 * worked out after hydration, so the server HTML always has the first label.
 * Never printed.
 */
export function MakeItButton({
  recipe,
  slugPath,
  unit,
  servings,
  version,
  mocktail,
  picks,
}: MakeItButtonProps) {
  const t = useTranslations("guidedMode");
  const locale = useLocale() as Locale;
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

  // Read on every render on the client (so it follows the servings, version,
  // and mocktail switches); the server render has no `sessionStorage` and
  // always says "Make it step by step".
  const resumeStep = useSyncExternalStore(
    noSubscription,
    () => savedStep(resumeKey, fingerprint, steps.length),
    noSavedStep,
  );

  return (
    <LinkButton
      href={{
        pathname: `/recipes/${slugPath}/make`,
        query: guidedQuery({
          unit,
          servings,
          versionId: version?.id ?? null,
          mocktail: mocktailOn,
          picks: carriedPicks,
        }),
      }}
      className="min-h-12 w-full self-start text-body sm:w-auto print:hidden"
    >
      {resumeStep === null ? t("makeItButton") : t("continueMaking", { step: resumeStep })}
    </LinkButton>
  );
}
