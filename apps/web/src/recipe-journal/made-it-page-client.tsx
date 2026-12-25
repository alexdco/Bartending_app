"use client";

import Image from "next/image";
import { useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  buildRecipeSlugPath,
  formatMonthHeading,
  groupByMonth,
  isRecipeImageBucketUrl,
  recipeImageUrl,
  withRemovedRows,
  type EntryListItem,
  type MadeItHistoryEntry,
} from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { EntryRow, LiveAnnouncement, RemovedRow, useRemovedEntries } from "./entry-rows";
import { useMadeItEntries, useMadeItSummary } from "./use-recipe-journal";

// Spec 0079 AC-7 to AC-9: every visible make, newest first, under month
// headings that stay continuous across "Load more" pages. Owner private,
// client rendered, never indexed.

export function MadeItPageClient() {
  const t = useTranslations("recipeJournal");
  const locale = useLocale();
  const summary = useMadeItSummary();
  const entries = useMadeItEntries();
  const removedState = useRemovedEntries<MadeItHistoryEntry>();

  const loaded = useMemo(() => entries.data?.pages.flat() ?? [], [entries.data]);
  const months = useMemo(
    () =>
      groupByMonth(
        withRemovedRows(loaded, removedState.removed).map((item) => ({
          ...item,
          madeOn: item.entry.madeOn,
        })),
      ),
    [loaded, removedState.removed],
  );

  const error = summary.error ?? entries.error;
  const retry = () => {
    void summary.refetch();
    void entries.refetch();
  };

  return (
    <div className="flex flex-col gap-four p-six">
      <BackButton fallbackHref="/saved" />
      <Text variant="display" as="h1">
        {t("historyTitle")}
      </Text>

      {error ? (
        <EmptyState
          title={t("historyLoadError")}
          action={<Button onClick={retry}>{t("retry")}</Button>}
        />
      ) : summary.data === undefined || entries.data === undefined ? (
        <div className="flex justify-center py-six">
          <Spinner label={t("loading")} />
        </div>
      ) : summary.data.makeCount === 0 &&
        loaded.length === 0 &&
        removedState.removed.length === 0 ? (
        <EmptyState title={t("historyEmpty")} />
      ) : (
        <>
          <Text variant="body">
            {t("historyTotals", {
              makes: summary.data.makeCount,
              drinks: summary.data.drinkCount,
            })}
          </Text>

          {months.map((month) => (
            <section key={month.monthKey} className="flex flex-col gap-one">
              <Text variant="subheading" as="h2">
                {formatMonthHeading(month.monthKey, locale)}
              </Text>
              <ul className="flex flex-col">
                {month.entries.map((item) => (
                  <HistoryItem key={item.entry.id} item={item} removedState={removedState} />
                ))}
              </ul>
            </section>
          ))}
          <LiveAnnouncement text={removedState.announcement} />

          {entries.hasNextPage && (
            <div className="flex justify-center">
              <Button
                variant="secondary"
                disabled={entries.isFetchingNextPage}
                onClick={() => void entries.fetchNextPage()}
              >
                {entries.isFetchingNextPage ? t("loadingMore") : t("loadMore")}
              </Button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

interface HistoryItemProps {
  readonly item: EntryListItem<MadeItHistoryEntry>;
  readonly removedState: ReturnType<typeof useRemovedEntries<MadeItHistoryEntry>>;
}

function HistoryItem({ item, removedState }: HistoryItemProps) {
  const { entry } = item;
  if (item.kind === "removed") {
    return (
      <RemovedRow
        entry={entry}
        error={removedState.errors[entry.id]}
        undoDisabled={removedState.pending.has(entry.id)}
        onUndo={removedState.undo}
        onExpire={removedState.expire}
      />
    );
  }
  const cardImageUrl = recipeImageUrl(entry.imageUrl, "card");
  return (
    <EntryRow
      entry={entry}
      drinkName={entry.name}
      error={removedState.errors[entry.id]}
      onRemove={removedState.remove}
      lead={
        <Link
          href={`/recipes/${buildRecipeSlugPath(entry.recipeId, entry.name, entry.baseName)}`}
          className="flex min-w-0 shrink-0 items-center gap-two rounded-small focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus sm:w-64"
        >
          <span className="relative size-12 shrink-0 overflow-hidden rounded-small">
            <Image
              src={cardImageUrl ?? "/recipe-placeholder.svg"}
              alt=""
              fill
              sizes="48px"
              unoptimized={isRecipeImageBucketUrl(cardImageUrl)}
              className="object-cover"
            />
          </span>
          <Text variant="body" as="span" className="truncate font-medium">
            {entry.name}
          </Text>
        </Link>
      }
    />
  );
}
