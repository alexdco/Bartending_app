"use client";

import { useTranslations } from "next-intl";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Text } from "@/components/text";

// Spec 0010 AC-5: a failed region list or popular list query on the server
// rendered popular pages shows the shared error state with a retry action,
// matching the search error state (spec 0004 AC-8). Server errors already
// reach Sentry through the request error hook, so nothing is logged here.
export function PopularErrorState({ onRetry }: { onRetry: () => void }) {
  const t = useTranslations("popular");
  const tCommon = useTranslations("common");

  return (
    <div className="flex flex-col gap-four p-six">
      <BackButton />
      <Text variant="display" as="h1">
        {t("title")}
      </Text>
      <EmptyState
        title={tCommon("somethingWentWrong")}
        description={t("errorDescription")}
        action={<Button onClick={onRetry}>{tCommon("retry")}</Button>}
      />
    </div>
  );
}
