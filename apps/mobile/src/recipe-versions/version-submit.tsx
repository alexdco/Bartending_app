import { useRouter } from "expo-router";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  buildRecipeVersionSubmitOpenedEvent,
  versionSubmitAction,
  type VersionSubmission,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";

import { useSession } from "@/auth/use-session";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useMocktailsOnly } from "@/mocktails/mocktails-context";

/**
 * Spec 0083 AC-15, AC-16, matching web's version-submit.tsx: the Submit slot
 * of a version. Hidden in mocktails only mode (spec 0064 AC-20); a guest
 * gets a sign in button; otherwise Submit, "Submit again" on a rejected
 * submission, or nothing while one is pending (the status says so).
 */
export function VersionSubmitAction({
  versionId,
  recipeId,
  submission,
}: {
  versionId: string;
  /** The original's id, null once it is gone; analytics only (AC-22). */
  recipeId: string | null;
  submission: VersionSubmission | null;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const mocktailsOnly = useMocktailsOnly();
  const { isLinked, isLoading } = useSession();

  if (mocktailsOnly || isLoading) {
    return null;
  }
  if (!isLinked) {
    return (
      <Button variant="secondary" onPress={() => router.push("/account")}>
        {t("recipeVersion.signInToSubmit")}
      </Button>
    );
  }

  const trackOpened = (resubmit: boolean) => {
    const event = buildRecipeVersionSubmitOpenedEvent({ recipe_id: recipeId, resubmit });
    track(event.name, event.properties);
  };

  const action = versionSubmitAction(submission);
  switch (action.kind) {
    case "waiting":
      return null;
    case "resubmit":
      return (
        <Button
          variant="secondary"
          onPress={() => {
            trackOpened(true);
            router.push({
              pathname: "/my-recipes/[id]/edit",
              params: { id: action.submissionId, fromVersion: versionId },
            });
          }}
        >
          {t("recipeVersion.submitAgain")}
        </Button>
      );
    case "submit":
      return (
        <Button
          variant="secondary"
          onPress={() => {
            trackOpened(false);
            router.push({ pathname: "/my-recipes/new", params: { fromVersion: versionId } });
          }}
        >
          {t("recipeVersion.submit")}
        </Button>
      );
  }
}

/**
 * AC-16: the newest submission's status, in words. Published opens the live
 * recipe (when `linked`), or says it was removed; Not accepted shows the
 * reason as plain text.
 */
export function VersionSubmissionStatus({
  submission,
  linked = true,
}: {
  submission: VersionSubmission | null;
  /** False inside a row that is itself pressable (My versions): text only. */
  linked?: boolean;
}) {
  const { t } = useTranslation();
  const router = useRouter();
  const mocktailsOnly = useMocktailsOnly();

  if (!submission || mocktailsOnly) {
    return null;
  }
  if (submission.status === "pending") {
    return (
      <Text variant="bodySmall" muted>
        {t("recipeVersion.statusWaiting")}
      </Text>
    );
  }
  if (submission.status === "approved") {
    const recipeId = submission.approvedRecipeRemoved ? null : submission.approvedRecipeId;
    if (recipeId === null) {
      return (
        <Text variant="bodySmall" muted>
          {t("submissions.removedFromCatalog")}
        </Text>
      );
    }
    return linked ? (
      <Text
        variant="bodySmall"
        muted
        accessibilityRole="link"
        style={styles.link}
        onPress={() => router.push({ pathname: "/recipe/[id]", params: { id: recipeId } })}
      >
        {t("recipeVersion.statusPublished")}
      </Text>
    ) : (
      <Text variant="bodySmall" muted>
        {t("recipeVersion.statusPublished")}
      </Text>
    );
  }
  return (
    <View style={styles.rejected}>
      <Text variant="bodySmall" muted>
        {t("recipeVersion.statusNotAccepted")}
      </Text>
      {submission.rejectionReason && <Text variant="bodySmall">{submission.rejectionReason}</Text>}
    </View>
  );
}

const styles = StyleSheet.create({
  link: {
    textDecorationLine: "underline",
  },
  rejected: {
    gap: Spacing.half,
  },
});
