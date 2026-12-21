"use client";

import { useMemo } from "react";
import { guidedSourceFromSubmission, type MocktailPicks } from "@bartendingapp/shared";
import { useSession } from "@/auth/use-session";
import { useMyRecipeSubmission } from "@/submissions/use-submissions";
import type { GuidedLoad } from "./use-guided-recipe";

const NO_PICKS: MocktailPicks = {};

/**
 * Loads one of your own submissions for guided mode (spec 0103 AC-2, AC-15)
 * through the same read the edit form uses. Only the author can read it, and
 * only from a signed in account: a guest, another user's id, or an id that no
 * longer exists shows not found. A submission has no method (so no timer), no
 * servings, no mocktail, and no Log it.
 */
export function useGuidedSubmission(submissionId: string): GuidedLoad {
  const { isLinked, isLoading } = useSession();
  const query = useMyRecipeSubmission(submissionId);
  const submission = query.data ?? null;
  // Memoized, so the steps and the resume fingerprint stay stable across renders.
  const source = useMemo(
    () => (submission === null ? null : guidedSourceFromSubmission(submission)),
    [submission],
  );

  if (isLoading) return { status: "loading" };
  if (!isLinked) return { status: "not_found" };
  if (query.isError) return { status: "error", retry: () => void query.refetch() };
  if (query.isPending) return { status: "loading" };
  if (submission === null || source === null) return { status: "not_found" };
  return {
    status: "ready",
    recipe: null,
    name: submission.name,
    source,
    logRecipeId: null,
    mocktail: null,
    picks: NO_PICKS,
  };
}
