"use client";

// The /admin/articles list (spec 0069 AC-1, AC-8, AC-9). Filters live in the
// URL search params (status, category, q), so Back from an edit page returns
// to the same filtered list.

import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import {
  buildLearnArticleSlugPath,
  isLearnArticleStatus,
  isLearnCategory,
  LEARN_ARTICLE_STATUSES,
  LEARN_CATEGORIES,
  type AdminLearnArticleFilters,
  type AdminLearnArticleListRow,
} from "@bartendingapp/shared";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { archiveLearnArticle, deleteLearnArticle } from "./learn-article-actions";
import { ADMIN_LEARN_ARTICLES_QUERY_KEY, useAdminLearnArticles } from "./use-admin-learn-articles";

const SEARCH_DEBOUNCE_MS = 300;

const statusKey = {
  draft: "articleStatusDraft",
  published: "articleStatusPublished",
  archived: "articleStatusArchived",
} as const;

const badgeClass = {
  draft: "border-border text-text-muted",
  published: "border-accent text-text",
  archived: "border-border text-text-muted line-through",
} as const;

const selectClass =
  "rounded-small border border-border bg-surface-control px-three py-two text-body text-text";

function readFilters(params: URLSearchParams): AdminLearnArticleFilters {
  const status = params.get("status");
  const category = params.get("category");
  const q = params.get("q")?.trim();
  return {
    ...(isLearnArticleStatus(status) ? { status } : {}),
    ...(isLearnCategory(category) ? { category } : {}),
    ...(q ? { q } : {}),
  };
}

export function AdminLearnArticleList() {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tCategory = useTranslations("learn.categories");
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();

  const filters = useMemo(
    () => readFilters(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );
  const [search, setSearch] = useState(filters.q ?? "");

  const setParam = (key: "status" | "category" | "q", value: string | undefined) => {
    const next = new URLSearchParams(searchParams.toString());
    if (value) next.set(key, value);
    else next.delete(key);
    const query = next.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };

  // The search waits until typing stops, and sends nothing when empty.
  useEffect(() => {
    const trimmed = search.trim();
    if (trimmed === (filters.q ?? "")) return;
    const timer = window.setTimeout(() => setParam("q", trimmed || undefined), SEARCH_DEBOUNCE_MS);
    return () => window.clearTimeout(timer);
    // setParam reads the latest params on each render; the timer only needs search.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  const { data, error, isPending, isFetchingNextPage, hasNextPage, fetchNextPage, refetch } =
    useAdminLearnArticles(filters);
  const rows = useMemo(() => data?.pages.flatMap((page) => page.rows) ?? [], [data]);
  const hasFilters = Boolean(filters.status || filters.category || filters.q);

  return (
    <div className="flex flex-col gap-four">
      <div className="flex flex-wrap items-end justify-between gap-three">
        <div className="flex flex-wrap items-end gap-four">
          <Input
            label={t("articleSearch")}
            placeholder={t("articleSearchPlaceholder")}
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            className="max-w-sm"
          />
          <div className="flex flex-col gap-one">
            <label htmlFor="articleStatusFilter" className="text-label font-medium text-text">
              {t("articleStatus")}
            </label>
            <select
              id="articleStatusFilter"
              value={filters.status ?? ""}
              onChange={(event) => setParam("status", event.target.value || undefined)}
              className={selectClass}
            >
              <option value="">{t("articleFilterAll")}</option>
              {LEARN_ARTICLE_STATUSES.map((status) => (
                <option key={status} value={status}>
                  {t(statusKey[status])}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-one">
            <label htmlFor="articleCategoryFilter" className="text-label font-medium text-text">
              {t("articleCategory")}
            </label>
            <select
              id="articleCategoryFilter"
              value={filters.category ?? ""}
              onChange={(event) => setParam("category", event.target.value || undefined)}
              className={selectClass}
            >
              <option value="">{t("articleFilterAll")}</option>
              {LEARN_CATEGORIES.map((category) => (
                <option key={category} value={category}>
                  {tCategory(category)}
                </option>
              ))}
            </select>
          </div>
        </div>
        <Link
          href="/admin/articles/new"
          className="inline-flex items-center justify-center gap-two rounded-medium bg-accent px-four py-two text-label font-medium text-accent-text transition-colors hover:bg-accent-hover"
        >
          {t("newArticle")}
        </Link>
      </div>

      {error ? (
        <div className="flex flex-col items-start gap-two" role="alert">
          <Text variant="bodySmall" muted>
            {t("articlesLoadFailed")}
          </Text>
          <Button variant="secondary" onClick={() => void refetch()}>
            {tCommon("retry")}
          </Button>
        </div>
      ) : isPending ? (
        <div className="flex justify-center py-four">
          <Spinner label={t("articlesLoading")} />
        </div>
      ) : rows.length === 0 ? (
        <EmptyState title={hasFilters ? t("articlesNoMatch") : t("articlesEmpty")} />
      ) : (
        <div className="flex flex-col gap-three">
          <ul className="flex flex-col gap-three">
            {rows.map((row) => (
              <li key={row.id}>
                <AdminLearnArticleRow row={row} />
              </li>
            ))}
          </ul>
          {hasNextPage && (
            <Button
              variant="secondary"
              onClick={() => void fetchNextPage()}
              disabled={isFetchingNextPage}
              className="self-center"
            >
              {isFetchingNextPage ? t("loadingMore") : t("loadMore")}
            </Button>
          )}
        </div>
      )}
    </div>
  );
}

function AdminLearnArticleRow({ row }: { row: AdminLearnArticleListRow }) {
  const t = useTranslations("admin");
  const tCategory = useTranslations("learn.categories");
  const locale = useLocale();
  const queryClient = useQueryClient();
  const [busy, setBusy] = useState(false);
  const [rowError, setRowError] = useState<string | null>(null);

  const everPublished = row.publishedAt !== null;
  const updated = new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(
    new Date(row.updatedAt),
  );

  const run = async (action: () => Promise<{ error: { reason: string } | null }>) => {
    setBusy(true);
    setRowError(null);
    try {
      const result = await action();
      if (result.error) {
        setRowError(
          result.error.reason === "stale"
            ? t("articleStale")
            : result.error.reason === "was_published"
              ? t("articleWasPublished")
              : t("articleActionFailed"),
        );
        return;
      }
      await queryClient.invalidateQueries({ queryKey: ADMIN_LEARN_ARTICLES_QUERY_KEY });
    } catch {
      setRowError(t("articleActionFailed"));
    } finally {
      setBusy(false);
    }
  };

  const onArchive = () => {
    if (!window.confirm(t("articleConfirmArchive", { title: row.title }))) return;
    void run(() => archiveLearnArticle(row.id, row.updatedAt));
  };

  const onDelete = () => {
    if (!window.confirm(t("articleConfirmDelete", { title: row.title }))) return;
    void run(() => deleteLearnArticle(row.id));
  };

  return (
    <div className="flex flex-wrap items-center justify-between gap-three rounded-medium border border-border p-four">
      <div className="flex min-w-0 flex-col gap-one">
        <Link
          href={`/admin/articles/${row.id}/edit`}
          className="underline-offset-4 hover:underline"
        >
          <Text variant="label" as="span">
            {row.title}
          </Text>
        </Link>
        <div className="flex flex-wrap items-center gap-two">
          <span className={`rounded-full border px-two text-body-small ${badgeClass[row.status]}`}>
            {t(statusKey[row.status])}
          </span>
          <Text variant="bodySmall" muted as="span">
            {tCategory(row.category)} · {t("articleUpdatedOn", { date: updated })}
          </Text>
        </div>
        {rowError && (
          <span role="alert" className="text-body-small text-danger">
            {rowError}
          </span>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-three">
        {row.status === "published" && (
          <Link
            href={`/learn/${row.category}/${buildLearnArticleSlugPath(row.id, row.title)}`}
            className="text-label underline-offset-4 hover:underline"
          >
            {t("articleViewLive")}
          </Link>
        )}
        {everPublished && row.status !== "archived" && (
          <Button variant="secondary" onClick={onArchive} disabled={busy}>
            {t("articleArchive")}
          </Button>
        )}
        {!everPublished && (
          <Button variant="secondary" onClick={onDelete} disabled={busy}>
            {t("articleDelete")}
          </Button>
        )}
      </div>
    </div>
  );
}
