import { useLocalSearchParams, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { parseGuidedParams, type GuidedParams } from "@bartendingapp/shared";

import { GuidedModeScreen } from "@/guided-mode/guided-mode-screen";
import { useGuidedSubmission } from "@/guided-mode/use-guided-recipe";
import { withMocktailsHidden } from "@/mocktails/with-mocktails-hidden";

/** A submission carries no params: oz, one serving, no version, no mocktail (AC-2). */
const SUBMISSION_PARAMS: GuidedParams = parseGuidedParams({});

// Spec 0103 AC-2: guided make it mode for one of your own submissions.
function SubmissionGuidedModeScreen() {
  const { t } = useTranslation();
  const router = useRouter();
  const { id } = useLocalSearchParams<{ id: string }>();
  const load = useGuidedSubmission(id);

  return (
    <GuidedModeScreen
      load={load}
      resumeId={id}
      params={SUBMISSION_PARAMS}
      wayBack={{
        fallback: () => router.replace("/my-recipes"),
        backLabel: t("guidedMode.backToMyRecipes"),
        notFoundLabel: t("guidedMode.backToMyRecipes"),
      }}
    />
  );
}

// Hidden in mocktails only mode, as the rest of My recipes (spec 0064 AC-20).
export default withMocktailsHidden(SubmissionGuidedModeScreen);
