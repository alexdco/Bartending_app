"use client";

import { useMemo } from "react";
import { resolveGuidedSubmissionLoad } from "@bartendingapp/shared";
import { useSession } from "@/auth/use-session";
import { useMyRecipeSubmission } from "@/submissions/use-submissions";
import { withRetry, type GuidedLoad } from "./use-guided-recipe";

/**
 * Loads one of your own submissions for guided mode (spec 0103 AC-2, AC-15)
 * through the same read the edit form uses; the shared
 * `resolveGuidedSubmissionLoad` decides the state (a guest, another user's
 * id, or a removed id is not found).
 */
export function useGuidedSubmission(submissionId: string): GuidedLoad {
  const { isLinked, isLoading } = useSession();
  const query = useMyRecipeSubmission(submissionId);
  const state = useMemo(
    () =>
      resolveGuidedSubmissionLoad({
        sessionLoading: isLoading,
        isLinked,
        submission: { status: query.status, data: query.data },
      }),
    [isLoading, isLinked, query.status, query.data],
  );
  return withRetry(state, () => void query.refetch());
}
