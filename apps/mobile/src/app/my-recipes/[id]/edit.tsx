import { useLocalSearchParams } from "expo-router";
import { useTranslation } from "react-i18next";
import { parseVersionQuery } from "@bartendingapp/shared";

import { withMocktailsHidden } from "@/mocktails/with-mocktails-hidden";
import { EditSubmission } from "@/submissions/submission-form";
import { SubmissionScreen } from "@/submissions/submission-screen";

// Spec 0064 AC-6: edit and resubmit a pending or rejected submission.
// Spec 0083 AC-16: `fromVersion` ("Submit again") refreshes the name, lines,
// and instructions from that version.
function EditRecipeSubmissionScreen() {
  const { t } = useTranslation();
  const { id, fromVersion } = useLocalSearchParams<{ id: string; fromVersion?: string }>();

  return (
    <SubmissionScreen title={t("submissions.editTitle")}>
      <EditSubmission submissionId={id} fromVersionId={parseVersionQuery(fromVersion)} />
    </SubmissionScreen>
  );
}

// Hidden in mocktails only mode (spec 0064 AC-20).
export default withMocktailsHidden(EditRecipeSubmissionScreen);
