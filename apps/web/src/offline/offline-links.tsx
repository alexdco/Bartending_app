"use client";

import { useIsRestoring, useQueryClient } from "@tanstack/react-query";
import { useTranslations } from "next-intl";
import type { Locale, Profile, RecipeDetail } from "@bartendingapp/shared";
import { Text } from "@/components/text";
import { profileQueryKey } from "@/auth/use-preferences";
import { getRecentlyViewedRecipeIds } from "@/recipes/recently-viewed-storage";
import { recipeDetailQueryKey } from "@/recipes/use-recipe-detail";
import { offlineLinkSections, type OfflineLinkTarget } from "./offline-link-targets";

/**
 * Every offline link is a plain `<a href>`, a full page load, never the
 * next-intl Link, so the router never reconciles this route with the URL.
 */
export function OfflineLink({ href, children }: { href: string; children: React.ReactNode }) {
  return (
    <a
      href={href}
      className="inline-flex items-center justify-center gap-two rounded-medium bg-accent px-four py-two text-label font-medium text-accent-text transition-colors hover:opacity-90"
    >
      {children}
    </a>
  );
}

function SavedList({ title, targets }: { title: string; targets: readonly OfflineLinkTarget[] }) {
  if (targets.length === 0) return null;
  return (
    <section className="flex flex-col gap-two">
      <Text variant="heading" as="h2">
        {title}
      </Text>
      <ul className="flex flex-col gap-one">
        {targets.map((target) => (
          <li key={target.href}>
            <a href={target.href} className="underline underline-offset-4">
              {target.name}
            </a>
          </li>
        ))}
      </ul>
    </section>
  );
}

/** The two links every offline state offers: Favorites and Pantry. */
export function OfflineCoreLinks({ locale }: { locale: Locale }) {
  const t = useTranslations("offline");
  const tNav = useTranslations("nav");
  return (
    <nav aria-label={t("savedLinks")} className="flex flex-wrap gap-two">
      <OfflineLink href={`/${locale}/favorites`}>{tNav("favorites")}</OfflineLink>
      <OfflineLink href={`/${locale}/pantry`}>{tNav("pantry")}</OfflineLink>
    </nav>
  );
}

/**
 * Spec 0086 AC-7: Favorites and Pantry, each recently viewed recipe this
 * browser saved, and with Bartender Mode on, each saved Quick Build recipe.
 * Read from the restored cache, so it waits for the restore to finish.
 */
export function OfflineLinks({ locale }: { locale: Locale }) {
  const tHome = useTranslations("home");
  const tNav = useTranslations("nav");
  const queryClient = useQueryClient();
  const isRestoring = useIsRestoring();

  const sections = isRestoring
    ? null
    : offlineLinkSections({
        locale,
        recentlyViewedIds: getRecentlyViewedRecipeIds(),
        savedRecipe: (id) =>
          queryClient.getQueryData<RecipeDetail>(recipeDetailQueryKey(id, locale)),
        bartenderModeEnabled:
          queryClient.getQueryData<Profile>(profileQueryKey)?.bartenderModeEnabled,
        quickBuilds: queryClient
          .getQueriesData<{ name: string } | null>({ queryKey: ["quick-build-recipe"] })
          .map(([queryKey, data]) => ({ queryKey, data })),
      });

  return (
    <div className="flex flex-col gap-six">
      <OfflineCoreLinks locale={locale} />
      {sections && (
        <>
          <SavedList title={tHome("recentlyViewed")} targets={sections.recentRecipes} />
          {sections.quickBuilds && (
            <SavedList title={tNav("bartenderMode")} targets={sections.quickBuilds} />
          )}
        </>
      )}
    </div>
  );
}
