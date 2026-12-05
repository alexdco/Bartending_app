"use client";

import { useTranslations } from "next-intl";
import type { RecipeVersion } from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { useRecipeVersionSelection } from "./recipe-version-context";
import { editorStartQuery, type EditorStart } from "./version-query";
import { useAcknowledgeRecipeVersionOriginal, useDeleteRecipeVersion } from "./use-recipe-versions";
import { VersionSubmissionStatus, VersionSubmitAction } from "./version-submit";

export const SECONDARY_LINK_CLASS =
  "inline-flex items-center justify-center gap-two rounded-medium border border-border bg-surface px-four py-two text-label font-medium text-text transition-colors hover:bg-surface-selected";

/** The editor route for a recipe; `editId` opens a saved version. */
export function versionEditorHref(slugPath: string, editId?: string) {
  const pathname = `/recipes/${slugPath}/my-version`;
  return editId ? { pathname, query: { edit: editId } } : pathname;
}

/** The editor route for a new version from a mocktail or a swap (AC-11, AC-12). */
export function versionEditorStartHref(slugPath: string, start: EditorStart) {
  return { pathname: `/recipes/${slugPath}/my-version`, query: editorStartQuery(start) };
}

/** Spec 0083 AC-11, AC-12: "Save as my version" from the mocktail switch or a swap. */
export function SaveAsVersionLink({
  slugPath,
  start,
  label,
}: {
  slugPath: string;
  start: EditorStart;
  /** Names the swap for assistive tech in the banner (AC-23). */
  label?: string;
}) {
  const t = useTranslations("recipeVersion");
  return (
    <Link
      href={versionEditorStartHref(slugPath, start)}
      aria-label={label}
      className={`${SECONDARY_LINK_CLASS} self-start print:hidden`}
    >
      {t("saveAsMyVersion")}
    </Link>
  );
}

/** Spec 0083 AC-1: opens the editor from the recipe page, for every session. */
export function MakeMyVersionLink({ slugPath }: { slugPath: string }) {
  const t = useTranslations("recipeVersion");
  return (
    <Link
      href={versionEditorHref(slugPath)}
      className={`${SECONDARY_LINK_CLASS} self-start print:hidden`}
    >
      {t("makeMyVersion")}
    </Link>
  );
}

export interface VersionHeaderProps {
  version: RecipeVersion;
  /** The original's id (the recipe page this header sits on). */
  recipeId: string;
  recipeName: string;
  slugPath: string;
}

/**
 * Spec 0083 AC-6, AC-8, AC-14: "Your version of {recipe}" with Edit and
 * Delete, and the original changed notice with View original and Dismiss.
 */
export function VersionHeader({ version, recipeId, recipeName, slugPath }: VersionHeaderProps) {
  const t = useTranslations("recipeVersion");
  const selection = useRecipeVersionSelection();
  const remove = useDeleteRecipeVersion();
  const acknowledge = useAcknowledgeRecipeVersionOriginal();

  const onDelete = () => {
    if (!window.confirm(t("deleteConfirm", { name: version.name }))) {
      return;
    }
    remove.mutate(
      { id: version.id, recipeId },
      {
        onSuccess: (result) => {
          // Already gone counts as done: Original shows either way.
          if (result.ok || result.error === "not_found") {
            selection?.select(null);
          }
        },
      },
    );
  };

  const deleteFailed =
    remove.isError ||
    (remove.data !== undefined && !remove.data.ok && remove.data.error !== "not_found");

  return (
    <div className="flex flex-col gap-two rounded-medium border border-border p-three print:hidden">
      <Text variant="subheading" as="h3">
        {t("yourVersionOf", { recipe: recipeName })}
      </Text>
      <div className="flex flex-wrap gap-two">
        <Link href={versionEditorHref(slugPath, version.id)} className={SECONDARY_LINK_CLASS}>
          {t("edit")}
        </Link>
        <Button variant="secondary" onClick={onDelete} disabled={remove.isPending}>
          {t("delete")}
        </Button>
        <VersionSubmitAction
          versionId={version.id}
          recipeId={recipeId}
          submission={version.submission}
        />
      </div>
      <VersionSubmissionStatus submission={version.submission} />
      {deleteFailed && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("deleteFailed")}
        </Text>
      )}
      {version.originalChanged && (
        <div
          className="flex flex-col gap-two rounded-medium bg-surface-selected p-three"
          role="status"
        >
          <Text variant="bodySmall">{t("originalChanged")}</Text>
          <div className="flex flex-wrap gap-two">
            <Button variant="secondary" onClick={() => selection?.select(null)}>
              {t("viewOriginal")}
            </Button>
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
    </div>
  );
}

export interface RemovedLinesProps {
  /** Localized names of the original's unmatched lines, in its order. */
  names: readonly string[];
}

/** AC-6, AC-23: "Removed: {ingredient}" in text, not color alone. */
export function RemovedLines({ names }: RemovedLinesProps) {
  const t = useTranslations("recipeVersion");
  if (names.length === 0) {
    return null;
  }
  return (
    <ul className="flex flex-col gap-half">
      {names.map((name, index) => (
        <li key={`${index}-${name}`}>
          <Text variant="bodySmall" muted>
            {t("removed", { ingredient: name })}
          </Text>
        </li>
      ))}
    </ul>
  );
}
