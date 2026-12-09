"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  filterAdminGlossaryRows,
  NON_DEFAULT_LOCALES,
  type AdminGlossaryListFilters,
  type AdminGlossaryListRow,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { LinkButton } from "@/components/link-button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { useAdminGlossaryList, useSetGlossaryTermLinked } from "./use-admin-glossary";

type FilterKey = Exclude<keyof AdminGlossaryListFilters, "query">;

const FILTERS = [
  { key: "needsUpdate", label: "glossaryFilterNeedsUpdate" },
  { key: "hidden", label: "glossaryFilterHidden" },
  { key: "noForms", label: "glossaryFilterNoForms" },
  { key: "noReadMore", label: "glossaryFilterNoReadMore" },
] as const satisfies readonly { key: FilterKey; label: string }[];

/** The filters live in the URL, so Back from the editor returns to the same list (AC-2). */
function readFilters(params: URLSearchParams): AdminGlossaryListFilters {
  return {
    query: params.get("q") ?? "",
    needsUpdate: params.get("needsUpdate") === "1",
    hidden: params.get("hidden") === "1",
    noForms: params.get("noForms") === "1",
    noReadMore: params.get("noReadMore") === "1",
  };
}

/** The Glossary list (spec 0088 AC-2, AC-3): every term, search, four AND filters. */
export function AdminGlossaryList() {
  const t = useTranslations("admin");
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const filters = useMemo(
    () => readFilters(new URLSearchParams(searchParams.toString())),
    [searchParams],
  );
  const [query, setQuery] = useState(filters.query);
  const list = useAdminGlossaryList();

  const writeParam = (key: string, value: string | null) => {
    const next = new URLSearchParams(searchParams.toString());
    if (value === null || value === "") next.delete(key);
    else next.set(key, value);
    const search = next.toString();
    router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
  };

  const result = list.data?.ok ? list.data : null;
  const failed = list.error !== null || (list.data !== undefined && !list.data.ok);
  const rows = result ? filterAdminGlossaryRows(result.rows, { ...filters, query }) : [];

  return (
    <div className="flex flex-col gap-five">
      <div className="flex flex-col gap-four rounded-large border border-border bg-surface p-four">
        <div className="flex flex-wrap items-end justify-between gap-four">
          <Input
            label={t("glossarySearch")}
            value={query}
            onChange={(event) => {
              setQuery(event.target.value);
              writeParam("q", event.target.value.trim() === "" ? null : event.target.value);
            }}
            className="max-w-md"
          />
          <LinkButton href="/admin/glossary/new">{t("glossaryNewTerm")}</LinkButton>
        </div>
        <fieldset className="flex flex-col gap-two">
          <legend className="text-label font-medium text-text">{t("glossaryFilters")}</legend>
          <div className="flex flex-wrap gap-x-five gap-y-two pt-one">
            {FILTERS.map((filter) => (
              <label key={filter.key} className="flex items-center gap-two text-label text-text">
                <input
                  type="checkbox"
                  checked={filters[filter.key]}
                  onChange={(event) => writeParam(filter.key, event.target.checked ? "1" : null)}
                />
                {t(filter.label)}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      {failed ? (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-three rounded-large border border-danger bg-surface p-four"
        >
          <Text variant="body">{t("glossaryListLoadFailed")}</Text>
          <Button variant="secondary" onClick={() => void list.refetch()}>
            {t("glossaryRetry")}
          </Button>
        </div>
      ) : list.isPending || result === null ? (
        <div className="flex justify-center py-six">
          <Spinner label={t("glossaryLoading")} />
        </div>
      ) : result.rows.length === 0 ? (
        <EmptyState title={t("glossaryEmpty")} />
      ) : rows.length === 0 ? (
        <EmptyState title={t("glossaryNoMatches")} />
      ) : (
        <div className="flex flex-col gap-three">
          <Text variant="bodySmall" muted>
            {t("glossaryCount", { count: rows.length })}
          </Text>
          <ul className="flex flex-col overflow-hidden rounded-large border border-border bg-surface">
            {rows.map((row) => (
              <GlossaryRow key={row.id} row={row} onReload={() => void list.refetch()} />
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function GlossaryRow({ row, onReload }: { row: AdminGlossaryListRow; onReload: () => void }) {
  const t = useTranslations("admin");
  const format = useFormatter();
  const toggle = useSetGlossaryTermLinked();
  const statuses = NON_DEFAULT_LOCALES.map((locale) => row.statuses[locale]);
  const current = statuses.filter((s) => s === "current").length;
  const needUpdate = statuses.filter((s) => s === "needsUpdate").length;
  const missing = statuses.filter((s) => s === "missing").length;
  const outcome = toggle.data;
  const stale = outcome !== undefined && !outcome.ok && outcome.reason === "stale";
  const failed = outcome !== undefined && !outcome.ok && !stale ? outcome.message : null;

  return (
    <li className="flex flex-col gap-two border-b border-border p-four last:border-b-0">
      <div className="flex flex-wrap items-start justify-between gap-three">
        <div className="flex flex-col gap-one">
          <Link
            href={`/admin/glossary/${row.id}`}
            className="text-body font-medium text-text underline-offset-4 hover:underline"
          >
            {row.englishName ?? row.slug}
          </Link>
          <span className="font-mono text-label text-text-muted">{row.slug}</span>
        </div>
        <div className="flex flex-wrap items-center gap-two">
          <span
            className={`inline-flex items-center rounded-full border px-two py-one text-label ${
              row.linkInText ? "border-border text-text" : "border-danger text-danger"
            }`}
          >
            {row.linkInText ? t("glossaryShown") : t("glossaryHidden")}
          </span>
          <Button
            variant="secondary"
            disabled={toggle.isPending}
            onClick={() =>
              toggle.mutate({
                termId: row.id,
                linked: !row.linkInText,
                expectedUpdatedAt: row.updatedAt,
              })
            }
          >
            {row.linkInText ? t("glossaryHide") : t("glossaryShow")}
          </Button>
        </div>
      </div>
      <dl className="flex flex-wrap gap-x-five gap-y-one text-body-small">
        <div className="flex gap-one">
          <dt className="text-text-muted">{t("glossaryTranslations")}</dt>
          <dd className="text-text">
            {t("glossaryCoverage", { current, total: NON_DEFAULT_LOCALES.length })}
            {needUpdate > 0 && (
              <span className="text-danger">
                {" "}
                · {t("glossaryNeedUpdateCount", { count: needUpdate })}
              </span>
            )}
            {missing > 0 && (
              <span className="text-danger">
                {" "}
                · {t("glossaryMissingCount", { count: missing })}
              </span>
            )}
          </dd>
        </div>
        {row.noFormsCount > 0 && (
          <div className="flex gap-one">
            <dd className="text-danger">{t("glossaryNoFormsIn", { count: row.noFormsCount })}</dd>
          </div>
        )}
        <div className="flex gap-one">
          <dt className="text-text-muted">{t("glossaryReadMore")}</dt>
          <dd className="text-text">
            {row.learnArticle === null
              ? t("glossaryReadMoreNone")
              : `${row.learnArticle.title} · ${
                  row.learnArticle.status === "published"
                    ? t("glossaryArticlePublished")
                    : t("glossaryArticleNotPublished")
                }`}
          </dd>
        </div>
        <div className="flex gap-one">
          <dt className="text-text-muted">{t("glossaryUpdated")}</dt>
          <dd className="text-text">
            {format.dateTime(new Date(row.updatedAt), { dateStyle: "medium" })}
          </dd>
        </div>
      </dl>
      {stale && (
        <div
          role="alert"
          className="flex flex-wrap items-center gap-three text-body-small text-danger"
        >
          <span>{t("glossaryStale")}</span>
          <Button
            variant="secondary"
            onClick={() => {
              toggle.reset();
              onReload();
            }}
          >
            {t("glossaryReload")}
          </Button>
        </div>
      )}
      {failed !== null && (
        <p role="alert" className="text-body-small text-danger">
          {t("glossarySaveFailed", { message: failed })}
        </p>
      )}
    </li>
  );
}
