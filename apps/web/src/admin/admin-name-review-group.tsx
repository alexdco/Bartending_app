"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import type { AdminNameReviewRow } from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { useAdminNameReviewAction, type useAdminNameReviewQueue } from "./use-admin-review";

type Outcome = "stale" | "failed" | null;

/**
 * The Names group at the top of Needs review (spec 0068 AC-3, AC-4, AC-10,
 * AC-12): flagged candidates first, then ones still not screened after 6
 * hours. Renders nothing when there are none.
 */
export function AdminNameReviewGroup({
  query,
}: {
  query: ReturnType<typeof useAdminNameReviewQueue>;
}) {
  const t = useTranslations("admin");
  const [outcome, setOutcome] = useState<Outcome>(null);
  const rows = query.data?.pages.flatMap((page) => page.rows) ?? [];

  if (query.error) {
    return (
      <Text variant="bodySmall" muted>
        {t("review.names.loadFailed")}
      </Text>
    );
  }

  if (rows.length === 0 && outcome === null) return null;

  return (
    <section aria-labelledby="admin-name-review-heading" className="flex flex-col gap-three">
      <Text variant="heading" as="h2" id="admin-name-review-heading">
        {t("review.names.heading")}
      </Text>
      {outcome && (
        <Text
          variant="bodySmall"
          className={outcome === "failed" ? "text-danger" : undefined}
          muted={outcome === "stale"}
          role={outcome === "failed" ? "alert" : "status"}
        >
          {outcome === "failed" ? t("review.actionFailed") : t("review.names.stale")}
        </Text>
      )}
      {rows.length > 0 && (
        <ul className="flex flex-col gap-three">
          {rows.map((row) => (
            <li key={row.userId}>
              <NameReviewRow row={row} onOutcome={setOutcome} />
            </li>
          ))}
        </ul>
      )}
      {query.hasNextPage && (
        <Button
          variant="secondary"
          onClick={() => void query.fetchNextPage()}
          disabled={query.isFetchingNextPage}
          className="self-center"
        >
          {query.isFetchingNextPage ? t("loadingMore") : t("loadMore")}
        </Button>
      )}
    </section>
  );
}

function NameReviewRow({
  row,
  onOutcome,
}: {
  row: AdminNameReviewRow;
  onOutcome: (outcome: Outcome) => void;
}) {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const format = useFormatter();
  const action = useAdminNameReviewAction();
  const [isConfirmingReset, setIsConfirmingReset] = useState(false);

  const run = async (kind: "approve" | "reset") => {
    onOutcome(null);
    const result = await action.mutateAsync({ action: kind, row });
    setIsConfirmingReset(false);
    if (result.error) onOutcome("failed");
    else if (result.data === "stale") onOutcome("stale");
  };

  const labels = [
    row.label === "flagged" ? t("review.names.flagged") : t("review.names.notScreened"),
    ...(row.isExistingName ? [t("review.names.existingName")] : []),
  ];

  return (
    <div className="flex flex-col gap-two rounded-medium border border-border p-three">
      <div className="flex flex-wrap items-center justify-between gap-two">
        <Text variant="label" as="span">
          {labels.join(" · ")}
        </Text>
        <Text variant="bodySmall" muted as="span">
          {format.dateTime(new Date(row.submittedAt), { dateStyle: "medium", timeStyle: "short" })}
        </Text>
      </div>
      <dl className="grid grid-cols-[auto_1fr] gap-x-three gap-y-one">
        <dt>
          <Text variant="bodySmall" muted as="span">
            {t("review.names.candidate")}
          </Text>
        </dt>
        <dd>
          <Text variant="body" as="span" className="break-words">
            {row.candidate}
          </Text>
        </dd>
        <dt>
          <Text variant="bodySmall" muted as="span">
            {t("review.names.currentName")}
          </Text>
        </dt>
        <dd>
          <Text variant="body" as="span" className="break-words">
            {row.approvedName ?? t("review.names.noCurrentName")}
          </Text>
        </dd>
        {row.flagNote && (
          <>
            <dt>
              <Text variant="bodySmall" muted as="span">
                {t("review.names.note")}
              </Text>
            </dt>
            <dd>
              <Text variant="bodySmall" as="span">
                {row.flagNote}
              </Text>
            </dd>
          </>
        )}
      </dl>
      {row.screeningAttempts > 0 && (
        <Text variant="bodySmall" muted>
          {t("review.names.failedChecks", { count: row.screeningAttempts })}
        </Text>
      )}
      <div className="flex flex-wrap items-center gap-two self-end">
        {isConfirmingReset ? (
          <>
            <Text variant="bodySmall" muted>
              {t("review.names.resetConfirm")}
            </Text>
            <Button variant="secondary" onClick={() => setIsConfirmingReset(false)}>
              {tCommon("cancel")}
            </Button>
            <Button disabled={action.isPending} onClick={() => void run("reset")}>
              {t("review.names.reset")}
            </Button>
          </>
        ) : (
          <>
            <Button
              variant="secondary"
              disabled={action.isPending}
              onClick={() => void run("approve")}
              aria-label={t("review.names.approveLabel", { name: row.candidate })}
            >
              {t("review.names.approve")}
            </Button>
            <Button
              variant="secondary"
              disabled={action.isPending}
              onClick={() => setIsConfirmingReset(true)}
              aria-label={t("review.names.resetLabel", { name: row.candidate })}
            >
              {t("review.names.reset")}
            </Button>
          </>
        )}
      </div>
    </div>
  );
}
