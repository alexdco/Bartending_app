import { useMemo } from "react";
import {
  buildGuidedSteps,
  guidedFingerprint,
  guidedResumeKey,
  type GuidedSource,
  type GuidedStep,
  type MocktailPicks,
} from "@bartendingapp/shared";

import { useGuidedText } from "./use-guided-text";

export interface GuidedPlanInput {
  /** The catalog recipe id (also for a version), or the submission id. */
  readonly resumeId: string;
  readonly mocktail: boolean;
  readonly servings: number;
  readonly picks: MocktailPicks;
}

export interface GuidedPlan {
  readonly steps: readonly GuidedStep[];
  readonly resumeKey: string;
  readonly fingerprint: string;
}

/**
 * The steps, resume key, and fingerprint of one guided session (spec 0103
 * AC-5, AC-12), matching web's use-guided-plan.ts. The guided screen and the
 * recipe screen's button both use this, so "Continue making (step n)" finds
 * exactly the entry the screen saved.
 */
export function useGuidedPlan(source: GuidedSource, input: GuidedPlanInput): GuidedPlan {
  const text = useGuidedText();
  const { resumeId, mocktail, servings, picks } = input;
  const steps = useMemo(() => buildGuidedSteps(source, text.composed), [source, text.composed]);
  const fingerprint = useMemo(
    () => guidedFingerprint(steps, source.lines, servings, mocktail ? picks : {}),
    [steps, source.lines, servings, mocktail, picks],
  );
  const resumeKey = guidedResumeKey({
    kind: source.kind,
    id: resumeId,
    versionId: source.versionId,
    mocktail,
    servings,
  });
  return { steps, resumeKey, fingerprint };
}
