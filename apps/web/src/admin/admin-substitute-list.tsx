"use client";

import { useState } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  ADMIN_SUBSTITUTES_PAGE_SIZE,
  isAlcoholicCategory,
  type AdminSubstituteListFilters,
  type AdminSubstituteListRow,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { useAdminSubstituteList } from "./use-admin-substitutes";

type FilterKey = "notReviewed" | "usedLive" | "translationsPending" | "missingNa" | "doesntFit";

const FILTERS = [
  { key: "notReviewed", label: "swapsFilterNotReviewed" },
  { key: "usedLive", label: "swapsFilterUsedLive" },
  { key: "translationsPending", label: "swapsFilterTranslationsPending" },
  { key: "missingNa", label: "swapsFilterMissingNa" },
  { key: "doesntFit", label: "swapsFilterDoesntFit" },
] as const satisfies readonly { key: FilterKey; label: string }[];

const NO_FILTERS: Readonly<Record<FilterKey, boolean>> = {
  notReviewed: false,
  usedLive: false,
  translationsPending: false,
  missingNa: false,
  doesntFit: false,
};

/** The Swaps list (spec 0087 AC-2): search, five AND filters, pages of 50. */
export function AdminSubstituteList() {
  const t = useTranslations("admin");
  const [query, setQuery] = useState("");
  const [checked, setChecked] = useState(NO_FILTERS);
  const [page, setPage] = useState(0);
  // The last total a non empty page reported, for clamping a page that
  // emptied out (a save moved rows out of the filter).
  const [knownTotal, setKnownTotal] = useState(0);

  const filters: AdminSubstituteListFilters = { query, ...checked, page };
  const { data, error, isPending, isPlaceholderData } = useAdminSubstituteList(filters);
  const result = data?.ok ? data : null;

  if (result && result.total > 0 && result.total !== knownTotal) {
    setKnownTotal(result.total);
  }
  if (result && !isPlaceholderData && result.rows.length === 0 && page > 0) {
    setPage(
      Math.max(0, Math.min(page - 1, Math.ceil(knownTotal / ADMIN_SUBSTITUTES_PAGE_SIZE) - 1)),
    );
  }

  const total = result?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / ADMIN_SUBSTITUTES_PAGE_SIZE));
  const failed = error !== null || (data !== undefined && !data.ok);

  return (
    <div className="flex flex-col gap-five">
      <div className="flex flex-col gap-four rounded-large border border-border bg-surface p-four">
        <Text variant="body" muted>
          {t("swapsIntro")}
        </Text>
        <Input
          label={t("swapsSearch")}
          placeholder={t("searchByName")}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
          className="max-w-md"
        />
        <fieldset className="flex flex-col gap-two">
          <legend className="text-label font-medium text-text">{t("swapsFilters")}</legend>
          <div className="flex flex-wrap gap-x-five gap-y-two pt-one">
            {FILTERS.map((filter) => (
              <label key={filter.key} className="flex items-center gap-two text-label text-text">
                <input
                  type="checkbox"
                  checked={checked[filter.key]}
                  onChange={(event) => {
                    setChecked((current) => ({ ...current, [filter.key]: event.target.checked }));
                    setPage(0);
                  }}
                />
                {t(filter.label)}
              </label>
            ))}
          </div>
        </fieldset>
      </div>

      {failed ? (
        // AC-2: an error never shows stale rows as current.
        <div role="alert" className="rounded-large border border-danger bg-surface p-four">
          <Text variant="body">{t("swapsLoadFailed")}</Text>
        </div>
      ) : isPending ? (
        <div className="flex justify-center py-six">
          <Spinner label={t("swapsLoading")} />
        </div>
      ) : result === null || result.rows.length === 0 ? (
        <EmptyState title={t("swapsEmpty")} />
      ) : (
        <div className="flex flex-col gap-three">
          <Text variant="bodySmall" muted>
            {t("swapsCount", { count: total })}
          </Text>
          <ul
            aria-busy={isPlaceholderData}
            className={`flex flex-col overflow-hidden rounded-large border border-border bg-surface ${
              isPlaceholderData ? "opacity-60" : ""
            }`}
          >
            {result.rows.map((row) => (
              <SubstituteListRow key={row.id} row={row} />
            ))}
          </ul>
          <div className="flex items-center justify-center gap-three">
            <Button
              variant="secondary"
              onClick={() => setPage((current) => current - 1)}
              disabled={page === 0}
            >
              {t("previousPage")}
            </Button>
            <Text variant="bodySmall" muted>
              {t("pageOf", { page: page + 1, pages })}
            </Text>
            <Button
              variant="secondary"
              onClick={() => setPage((current) => current + 1)}
              disabled={page + 1 >= pages}
            >
              {t("nextPage")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function Tag({ children, tone = "plain" }: { children: string; tone?: "plain" | "warn" }) {
  return (
    <span
      className={`inline-flex items-center rounded-full border px-two py-one text-label ${
        tone === "warn" ? "border-danger text-danger" : "border-border text-text-muted"
      }`}
    >
      {children}
    </span>
  );
}

function SubstituteListRow({ row }: { row: AdminSubstituteListRow }) {
  const t = useTranslations("admin");
  const format = useFormatter();
  const alcoholic = isAlcoholicCategory(row.category);

  const review =
    row.source === null || row.reviewedAt === null
      ? t("swapNotReviewed")
      : `${row.source === "admin" ? t("swapReviewedByAdmin") : t("swapReviewedByScript")} · ${format.dateTime(new Date(row.reviewedAt), { dateStyle: "medium" })}`;

  return (
    <li className="border-b border-border last:border-b-0">
      <Link
        href={`/admin/swaps/${row.id}`}
        className="grid grid-cols-1 gap-two p-four transition-colors hover:bg-surface-selected focus-visible:bg-surface-selected sm:grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1.5fr)] sm:items-center"
      >
        <span className="flex flex-wrap items-center gap-two">
          <Text variant="label" as="span">
            {row.name}
          </Text>
          <Tag>{row.category ?? t("swapCategoryNotSet")}</Tag>
        </span>
        <span className="text-body-small text-text">
          {alcoholic
            ? `${t("swapsBarCount", { count: row.barCount })} · ${t("swapsNaCount", { count: row.naCount })}`
            : t("swapsOnlyCount", { count: row.barCount })}
        </span>
        <span className="flex flex-wrap items-center gap-two">
          <span
            className={`text-body-small ${row.source === null ? "text-text-muted" : "text-text"}`}
          >
            {review}
          </span>
          {row.translationsPending && <Tag>{t("swapsTranslationsPending")}</Tag>}
          {row.doesntFit && <Tag tone="warn">{t("swapsDoesntFit")}</Tag>}
        </span>
      </Link>
    </li>
  );
}
