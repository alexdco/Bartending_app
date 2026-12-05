"use client";

import { useTranslations } from "next-intl";
import {
  buildRecipeVersionSubmitOpenedEvent,
  versionSubmitAction,
  type VersionSubmission,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { useMocktailsOnly } from "@/age-gate/age-gate-store";
import { useSession } from "@/auth/use-session";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { SECONDARY_LINK_CLASS } from "./version-header";

const SUBMIT_FROM_VERSION = "fromVersion";

/**
 * Spec 0083 AC-15, AC-16: the Submit slot of a version. Hidden in mocktails
 * only mode (spec 0064 AC-20); a guest gets a sign in link; otherwise Submit,
 * "Submit again" on a rejected submission, or nothing while one is pending
 * (the status line says "Waiting for review").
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
  const t = useTranslations("recipeVersion");
  const mocktailsOnly = useMocktailsOnly();
  const { isLinked, isLoading } = useSession();

  if (mocktailsOnly || isLoading) {
    return null;
  }
  if (!isLinked) {
    return (
      <Link href="/account" className={SECONDARY_LINK_CLASS}>
        {t("signInToSubmit")}
      </Link>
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
        <Link
          href={{
            pathname: `/my-recipes/${action.submissionId}/edit`,
            query: { [SUBMIT_FROM_VERSION]: versionId },
          }}
          className={SECONDARY_LINK_CLASS}
          onClick={() => trackOpened(true)}
        >
          {t("submitAgain")}
        </Link>
      );
    case "submit":
      return (
        <Link
          href={{ pathname: "/my-recipes/new", query: { [SUBMIT_FROM_VERSION]: versionId } }}
          className={SECONDARY_LINK_CLASS}
          onClick={() => trackOpened(false)}
        >
          {t("submit")}
        </Link>
      );
  }
}

/**
 * AC-16: the newest submission's status, in words (never color alone).
 * Published links to the live recipe, or says it was removed; Not accepted
 * shows the reason as plain text.
 */
export function VersionSubmissionStatus({
  submission,
  linked = true,
}: {
  submission: VersionSubmission | null;
  /** False inside a row that is itself a link (My versions): text only. */
  linked?: boolean;
}) {
  const t = useTranslations("recipeVersion");
  const tSubmissions = useTranslations("submissions");
  const mocktailsOnly = useMocktailsOnly();

  if (!submission || mocktailsOnly) {
    return null;
  }
  if (submission.status === "pending") {
    return (
      <Text variant="bodySmall" muted>
        {t("statusWaiting")}
      </Text>
    );
  }
  if (submission.status === "approved") {
    if (submission.approvedRecipeId === null || submission.approvedRecipeRemoved) {
      return (
        <Text variant="bodySmall" muted>
          {tSubmissions("removedFromCatalog")}
        </Text>
      );
    }
    return linked ? (
      <Text variant="bodySmall" muted>
        <Link href={`/recipes/${submission.approvedRecipeId}`} className="underline">
          {t("statusPublished")}
        </Link>
      </Text>
    ) : (
      <Text variant="bodySmall" muted>
        {t("statusPublished")}
      </Text>
    );
  }
  return (
    <div className="flex flex-col gap-half">
      <Text variant="bodySmall" muted>
        {t("statusNotAccepted")}
      </Text>
      {submission.rejectionReason && (
        <Text variant="bodySmall" className="whitespace-pre-line wrap-break-word">
          {submission.rejectionReason}
        </Text>
      )}
    </div>
  );
}
