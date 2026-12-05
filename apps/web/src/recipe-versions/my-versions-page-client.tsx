"use client";

import { useLocale, useTranslations } from "next-intl";
import {
  buildRecipeSlugPath,
  groupMyRecipeVersions,
  type MyRecipeVersion,
} from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { VERSION_QUERY } from "./version-query";
import { useMyRecipeVersions } from "./use-recipe-versions";
import { VersionSubmissionStatus } from "./version-submit";

/** AC-10: the recipe page with the version selected, or the standalone view. */
export function myVersionHref(version: MyRecipeVersion) {
  if (version.originalVisible && version.recipeId) {
    const slugPath = buildRecipeSlugPath(
      version.recipeId,
      version.originalDisplayName,
      version.originalBaseName ?? version.originalDisplayName,
    );
    return { pathname: `/recipes/${slugPath}`, query: { [VERSION_QUERY]: version.id } };
  }
  return `/saved/versions/${version.id}`;
}

/** "Updated {date}" in the locale's date format (as spec 0079 dates). */
function formatUpdated(updatedAt: string, locale: string): string {
  const date = new Date(updatedAt);
  return Number.isNaN(date.getTime())
    ? updatedAt
    : new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(date);
}

/**
 * Spec 0083 AC-10: every visible version, grouped under its original's
 * translated name (or the stored name plus "no longer available"), groups
 * by most recent update, versions newest first.
 */
export function MyVersionsPageClient() {
  const t = useTranslations("recipeVersion");
  const locale = useLocale();
  const versions = useMyRecipeVersions();

  return (
    <div className="flex flex-col gap-four p-six">
      <BackButton fallbackHref="/saved" />
      <Text variant="display" as="h1">
        {t("myVersionsTitle")}
      </Text>

      {versions.isError ? (
        <EmptyState
          title={t("loadError")}
          action={<Button onClick={() => void versions.refetch()}>{t("retry")}</Button>}
        />
      ) : versions.data === undefined ? (
        <div className="flex justify-center py-six">
          <Spinner label={t("loading")} />
        </div>
      ) : versions.data.length === 0 ? (
        <EmptyState title={t("noVersions")} />
      ) : (
        <div className="flex flex-col gap-four">
          {groupMyRecipeVersions(versions.data).map((group) => (
            <section key={group.key} className="flex flex-col gap-two">
              <Text variant="heading" as="h2">
                {group.originalVisible
                  ? group.originalDisplayName
                  : t("originalUnavailable", { recipe: group.originalDisplayName })}
              </Text>
              <ul className="flex flex-col gap-one">
                {group.versions.map((version) => (
                  <li key={version.id}>
                    <Link
                      href={myVersionHref(version)}
                      className="flex flex-col rounded-medium border border-border bg-surface px-three py-two hover:bg-surface-selected focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
                    >
                      {/* Plain text only (AC-3). */}
                      <Text variant="body" as="span" className="wrap-break-word">
                        {version.name}
                      </Text>
                      <Text variant="bodySmall" as="span" muted>
                        {t("updatedOn", { date: formatUpdated(version.updatedAt, locale) })}
                      </Text>
                      <VersionSubmissionStatus submission={version.submission} linked={false} />
                    </Link>
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}
    </div>
  );
}
