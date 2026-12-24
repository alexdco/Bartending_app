import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { parseRecipeSubmissionFormEntry, parseVersionQuery } from "@bartendingapp/shared";

import { withMocktailsHidden } from "@/mocktails/with-mocktails-hidden";
import { NewSubmission } from "@/submissions/submission-form";
import { SubmissionScreen } from "@/submissions/submission-screen";

// Spec 0064 AC-1: submit a recipe. `from=search` marks the search prompt entry.
// Spec 0083 AC-15: `fromVersion` prefills the form from a saved version.
function SubmitRecipeScreen() {
  const { t } = useTranslation();
  const { from, fromVersion } = useLocalSearchParams<{ from?: string; fromVersion?: string }>();

  return (
    <SubmissionScreen title={t("submissions.submitTitle")} closeControl="close">
      <NewSubmission
        entry={parseRecipeSubmissionFormEntry(from)}
        fromVersionId={parseVersionQuery(fromVersion)}
      />
    </SubmissionScreen>
  );
}

// Hidden in mocktails only mode (spec 0064 AC-20).
export default withMocktailsHidden(SubmitRecipeScreen);
