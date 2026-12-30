"use client";

import Image from "next/image";
import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import {
  buildRecipeSlugPath,
  versionLineToDetail,
  type BatchUnit,
  type ConvertibleUnit,
  type RecipeVersionDetail,
  type VersionLineMark,
} from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { LinkButton } from "@/components/link-button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link, useRouter } from "@/i18n/navigation";
import { BatchPanel } from "@/recipes/batch-panel";
import { IngredientList } from "@/recipes/ingredient-list";
import { StrengthLine } from "@/recipes/strength-line";
import { SECONDARY_LINK_CLASS } from "./version-header";
import { VERSION_QUERY } from "./version-query";
import { VersionSubmissionStatus, VersionSubmitAction } from "./version-submit";
import {
  useAcknowledgeRecipeVersionOriginal,
  useDeleteRecipeVersion,
  useRecipeVersion,
} from "./use-recipe-versions";

const NO_PICK = () => undefined;

/**
 * Spec 0083 AC-9: a version on its own, for an original that is gone or
 * hidden in the current mode (AC-13). Name, lines, instructions, units,
 * strength, batch, Edit, and Delete, under the placeholder glass.
 */
export function StandaloneVersionPageClient({ id }: { id: string }) {
  const t = useTranslations("recipeVersion");
  const version = useRecipeVersion(id);

  return (
    <div className="flex max-w-3xl flex-col gap-four p-six">
      <BackButton fallbackHref="/saved/versions" />
      {version.isError ? (
        <EmptyState
          title={t("loadError")}
          action={<Button onClick={() => void version.refetch()}>{t("retry")}</Button>}
        />
      ) : version.isPending ? (
        <div className="flex justify-center py-six">
          <Spinner label={t("loading")} />
        </div>
      ) : version.data ? (
        <VersionView version={version.data} />
      ) : (
        <EmptyState
          title={t("versionUnavailable")}
          action={<LinkButton href="/saved/versions">{t("myVersionsTitle")}</LinkButton>}
        />
      )}
    </div>
  );
}

function VersionView({ version }: { version: RecipeVersionDetail }) {
  const t = useTranslations("recipeVersion");
  const tRecipe = useTranslations("recipe");
  const router = useRouter();
  const remove = useDeleteRecipeVersion();
  const acknowledge = useAcknowledgeRecipeVersionOriginal();
  const [toggleUnit, setToggleUnit] = useState<ConvertibleUnit>("oz");
  const [pickedBatchUnit, setPickedBatchUnit] = useState<BatchUnit | null>(null);
  const lines = useMemo(() => version.lines.map(versionLineToDetail), [version.lines]);
  // No marks here (there is no original to compare with); a mark list still
  // tells the list these are version lines, so no pantry or shopping buttons.
  const marks = useMemo<readonly VersionLineMark[]>(() => lines.map(() => "same"), [lines]);

  const originalName = version.originalDisplayName ?? version.originalName;
  const originalHref =
    version.originalVisible && version.recipeId
      ? {
          pathname: `/recipes/${buildRecipeSlugPath(
            version.recipeId,
            originalName,
            version.originalBaseName ?? originalName,
          )}`,
          query: { [VERSION_QUERY]: version.id },
        }
      : null;

  const onDelete = () => {
    if (!window.confirm(t("deleteConfirm", { name: version.name }))) {
      return;
    }
    remove.mutate(
      { id: version.id, recipeId: version.recipeId },
      {
        onSuccess: (result) => {
          if (result.ok || result.error === "not_found") {
            router.replace("/saved/versions");
          }
        },
      },
    );
  };
  const deleteFailed =
    remove.isError ||
    (remove.data !== undefined && !remove.data.ok && remove.data.error !== "not_found");

  return (
    <>
      <div className="flex items-center gap-three">
        <span className="relative size-20 shrink-0 overflow-hidden rounded-medium">
          <Image src="/recipe-placeholder.svg" alt="" fill sizes="80px" className="object-cover" />
        </span>
        <div className="flex min-w-0 flex-col gap-one">
          {/* Plain text only (AC-3). */}
          <Text variant="display" as="h1" className="wrap-break-word">
            {version.name}
          </Text>
          {originalHref ? (
            <Link href={originalHref} className="text-body text-text-muted underline">
              {t("basedOn", { recipe: originalName })}
            </Link>
          ) : (
            <Text variant="body" muted>
              {t("basedOnUnavailable", { recipe: version.originalName })}
            </Text>
          )}
        </div>
      </div>

      <div className="flex flex-wrap gap-two">
        <Link href={`/saved/versions/${version.id}/edit`} className={SECONDARY_LINK_CLASS}>
          {t("edit")}
        </Link>
        <Button variant="secondary" onClick={onDelete} disabled={remove.isPending}>
          {t("delete")}
        </Button>
        <VersionSubmitAction
          versionId={version.id}
          recipeId={version.recipeId}
          submission={version.submission}
        />
      </div>
      <VersionSubmissionStatus submission={version.submission} />
      {deleteFailed && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("deleteFailed")}
        </Text>
      )}

      {/* AC-8: shown only while the original is readable. */}
      {version.originalChanged && (
        <div
          className="flex flex-col gap-two rounded-medium bg-surface-selected p-three"
          role="status"
        >
          <Text variant="bodySmall">{t("originalChanged")}</Text>
          <div className="flex flex-wrap gap-two">
            {originalHref && (
              <Link href={{ pathname: originalHref.pathname }} className={SECONDARY_LINK_CLASS}>
                {t("viewOriginal")}
              </Link>
            )}
            <Button
              variant="secondary"
              onClick={() => acknowledge.mutate(version.id)}
              disabled={acknowledge.isPending}
            >
              {t("dismiss")}
            </Button>
          </div>
        </div>
      )}

      <StrengthLine
        recipe={{
          id: version.recipeId ?? version.id,
          ingredients: lines,
          method: null,
          credit: null,
        }}
      />

      <section className="flex flex-col gap-two">
        <Text variant="heading" as="h2">
          {tRecipe("ingredients")}
        </Text>
        <IngredientList
          ingredients={lines}
          mocktail={null}
          onPick={NO_PICK}
          unit={toggleUnit}
          onUnitChange={setToggleUnit}
          versionMarks={marks}
          alcoholFree={false}
          homeSwaps={false}
        />
      </section>

      <section className="flex flex-col gap-two">
        <Text variant="heading" as="h2">
          {tRecipe("instructions")}
        </Text>
        <Text variant="body" className="whitespace-pre-line">
          {version.instructions}
        </Text>
      </section>

      <BatchPanel
        recipeId={version.recipeId ?? version.id}
        method={null}
        ingredients={lines}
        unit={pickedBatchUnit ?? toggleUnit}
        onUnitChange={setPickedBatchUnit}
      />
    </>
  );
}
