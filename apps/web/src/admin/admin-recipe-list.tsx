"use client";

import { useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useFormatter, useTranslations } from "next-intl";
import {
  ADMIN_METHOD_FILTERS,
  isAdminRecipeSort,
  parseAdminMethodFilter,
  type AdminMethodFilter,
  type AdminRecipeSort,
  type AdminRecipeStatus,
  type AdminRecipeSummary,
} from "@bartendingapp/shared";
import { Link, usePathname, useRouter } from "@/i18n/navigation";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { alcoholicStatusKey } from "@/recipes/format";
import { useAdminRecipes } from "./use-admin-recipes";
import { useDeleteAdminRecipe } from "./use-admin-recipe-mutations";

/** The Method filter's option labels (spec 0090 AC-7). */
const METHOD_FILTER_LABELS = {
  any: "recipeMethodAny",
  not_set: "recipeMethodNotSet",
  none: "recipeMethodNone",
  shake: "recipeMethodShake",
  stir: "recipeMethodStir",
  build: "recipeMethodBuild",
  blend: "recipeMethodBlend",
  layer: "recipeMethodLayer",
} as const satisfies Record<AdminMethodFilter, string>;

export function AdminRecipeList() {
  const t = useTranslations("admin");
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState<AdminRecipeStatus>("live");
  const [sort, setSort] = useState<AdminRecipeSort>("newest");
  const [addedFrom, setAddedFrom] = useState("");
  const [addedTo, setAddedTo] = useState("");
  // Spec 0090 AC-7: the Method filter lives in the URL, so a Not set link
  // can be shared and Back from the editor keeps it.
  const searchParams = useSearchParams();
  const pathname = usePathname();
  const router = useRouter();
  const method = parseAdminMethodFilter(searchParams.get("method"));
  const { data, error, isPending, isFetchingNextPage, hasNextPage, fetchNextPage } =
    useAdminRecipes({ query, status, sort, method, addedFrom, addedTo });

  const setMethod = (next: AdminMethodFilter) => {
    const params = new URLSearchParams(searchParams.toString());
    if (next === "any") params.delete("method");
    else params.set("method", next);
    const search = params.toString();
    router.replace(search ? `${pathname}?${search}` : pathname, { scroll: false });
  };

  const recipes = useMemo(() => data?.pages.flatMap((page) => page.recipes) ?? [], [data]);
  const hasDateFilter = addedFrom !== "" || addedTo !== "";

  return (
    <div className="flex flex-col gap-four">
      <div className="flex flex-wrap items-end justify-between gap-three">
        <div className="flex flex-wrap items-end gap-four">
          <Input
            label={t("searchRecipes")}
            placeholder={t("searchByName")}
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            className="max-w-sm"
          />
          <div className="flex flex-col gap-one">
            <label htmlFor="recipeStatus" className="text-label font-medium text-text">
              {t("recipeStatus")}
            </label>
            <select
              id="recipeStatus"
              value={status}
              onChange={(event) => setStatus(event.target.value as AdminRecipeStatus)}
              className="rounded-small border border-border bg-surface-control px-three py-two text-body text-text"
            >
              <option value="live">{t("recipeStatusLive")}</option>
              <option value="deleted">{t("recipeStatusDeleted")}</option>
            </select>
          </div>
          <div className="flex flex-col gap-one">
            <label htmlFor="recipeSort" className="text-label font-medium text-text">
              {t("recipeSort")}
            </label>
            <select
              id="recipeSort"
              value={sort}
              onChange={(event) => {
                const next = event.target.value;
                if (isAdminRecipeSort(next)) setSort(next);
              }}
              className="rounded-small border border-border bg-surface-control px-three py-two text-body text-text"
            >
              <option value="newest">{t("recipeSortNewest")}</option>
              <option value="oldest">{t("recipeSortOldest")}</option>
              <option value="name_asc">{t("recipeSortNameAsc")}</option>
              <option value="name_desc">{t("recipeSortNameDesc")}</option>
            </select>
          </div>
          <div className="flex flex-col gap-one">
            <label htmlFor="recipeMethod" className="text-label font-medium text-text">
              {t("recipeMethod")}
            </label>
            <select
              id="recipeMethod"
              value={method}
              onChange={(event) => setMethod(parseAdminMethodFilter(event.target.value))}
              className="rounded-small border border-border bg-surface px-three py-two text-body text-text"
            >
              {ADMIN_METHOD_FILTERS.map((value) => (
                <option key={value} value={value}>
                  {t(METHOD_FILTER_LABELS[value])}
                </option>
              ))}
            </select>
          </div>
          <Input
            type="date"
            label={t("recipeAddedFrom")}
            value={addedFrom}
            max={addedTo || undefined}
            onChange={(event) => setAddedFrom(event.target.value)}
          />
          <Input
            type="date"
            label={t("recipeAddedTo")}
            value={addedTo}
            min={addedFrom || undefined}
            onChange={(event) => setAddedTo(event.target.value)}
          />
          {hasDateFilter && (
            <Button
              variant="secondary"
              onClick={() => {
                setAddedFrom("");
                setAddedTo("");
              }}
            >
              {t("recipeClearDates")}
            </Button>
          )}
        </div>
        <Link
          href="/admin/recipes/new"
          className="inline-flex items-center justify-center gap-two rounded-medium bg-accent px-four py-two text-label font-medium text-accent-text transition-colors hover:bg-accent-hover"
        >
          {t("addRecipe")}
        </Link>
      </div>

      {error ? (
        <Text variant="bodySmall" muted>
          {t("loadRecipesFailed")}
        </Text>
      ) : isPending ? (
        <div className="flex justify-center py-four">
          <Spinner label={t("loadingRecipes")} />
        </div>
      ) : recipes.length === 0 ? (
        <EmptyState title={t("noRecipes")} description={t("noRecipesDescription")} />
      ) : (
        <div className="flex flex-col gap-three">
          <ul className="flex flex-col gap-three">
            {recipes.map((recipe) => (
              <li key={recipe.id}>
                <AdminRecipeRow recipe={recipe} />
              </li>
            ))}
          </ul>
          {hasNextPage && (
            <Button
              variant="secondary"
              onClick={() => fetchNextPage()}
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

function AdminRecipeRow({ recipe }: { recipe: AdminRecipeSummary }) {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tStatus = useTranslations("alcoholicStatus");
  const format = useFormatter();
  const [isConfirmingDelete, setIsConfirmingDelete] = useState(false);
  const deleteRecipe = useDeleteAdminRecipe();
  const deleteError = deleteRecipe.isError
    ? "request_failed"
    : (deleteRecipe.data?.error?.reason ?? null);
  const isDeleted = recipe.deletedAt !== null;
  // Spec 0056 AC-7: a deleted recipe opens only when it is a locked catalog
  // recipe (to Reset it); the edit page 404s otherwise.
  const canOpen = !isDeleted || (recipe.adminLockedAt !== null && recipe.source === "catalog");

  return (
    <div className="flex items-center justify-between gap-three rounded-medium border border-border p-three">
      <div className="flex flex-col gap-one">
        <div className="flex items-center gap-two">
          <Text variant="label">{recipe.name}</Text>
          <span className="rounded-small bg-surface-selected px-two py-0.5 text-body-small text-text-muted">
            {t("source", { source: recipe.source })}
          </span>
          {recipe.adminLockedAt !== null && (
            <span
              className="rounded-small border border-border px-two py-0.5 text-body-small text-text-muted"
              title={t("lockedHint")}
            >
              {t("locked")}
            </span>
          )}
          {recipe.changedUpstream && (
            <span
              className="rounded-small border border-border px-two py-0.5 text-body-small text-text-muted"
              title={t("changedUpstreamHint")}
            >
              {t("changedUpstream")}
            </span>
          )}
          {recipe.fameScore === null && (
            <span
              className="rounded-small border border-border px-two py-0.5 text-body-small text-text-muted"
              title={t("unscoredHint")}
            >
              {t("unscored")}
            </span>
          )}
          {isDeleted && (
            <span className="rounded-small bg-surface-selected px-two py-0.5 text-body-small text-text-muted">
              {t("deleted")}
            </span>
          )}
        </div>
        <Text variant="bodySmall" muted>
          {recipe.glass ?? t("noGlass")} &middot;{" "}
          {tStatus(alcoholicStatusKey(recipe.alcoholicStatus))} &middot;{" "}
          {t("recipeAddedOn", {
            date: format.dateTime(new Date(recipe.createdAt), { dateStyle: "medium" }),
          })}
        </Text>
        {deleteError && (
          <span role="alert" className="text-body-small text-danger">
            {deleteError === "merge_target" ? t("deleteMergeTarget") : t("deleteFailed")}
          </span>
        )}
      </div>
      <div className="flex gap-two">
        {canOpen && (
          <Link
            href={`/admin/recipes/${recipe.id}/edit`}
            className="inline-flex items-center justify-center gap-two rounded-medium border border-border bg-surface px-four py-two text-label font-medium text-text transition-colors hover:bg-surface-selected"
          >
            {t("edit")}
          </Link>
        )}
        {isDeleted ? null : isConfirmingDelete ? (
          <>
            <Button variant="secondary" onClick={() => setIsConfirmingDelete(false)}>
              {tCommon("cancel")}
            </Button>
            <Button
              disabled={deleteRecipe.isPending}
              onClick={() => deleteRecipe.mutate(recipe.id)}
            >
              {tCommon("delete")}
            </Button>
          </>
        ) : (
          <Button variant="secondary" onClick={() => setIsConfirmingDelete(true)}>
            {tCommon("delete")}
          </Button>
        )}
      </div>
    </div>
  );
}
