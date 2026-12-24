"use client";

import { useIsRestoring } from "@tanstack/react-query";
import type { Locale } from "@bartendingapp/shared";
import { QuickBuildPageClient } from "@/service/quick-build-page-client";
import { useQuickBuildRecipe, type QuickBuildKind } from "@/service/use-quick-build-recipe";
import { OfflineNotAvailable } from "./offline-not-available";

/**
 * Spec 0086 AC-8: a Quick Build recipe saved on this browser renders the
 * existing Quick Build screen from the persisted query (closing spec 0023
 * AC-6 on web after a tab is closed). One not saved gets the not available
 * state, never the screen's spinner on a paused query (AC-6, AC-20).
 */
export function OfflineQuickBuildView({
  kind,
  id,
  locale,
}: {
  kind: QuickBuildKind;
  id: string;
  locale: Locale;
}) {
  const isRestoring = useIsRestoring();
  const { data, fetchStatus } = useQuickBuildRecipe(kind, id);

  if (data !== undefined) return <QuickBuildPageClient kind={kind} id={id} />;

  if (isRestoring || fetchStatus === "fetching") {
    return (
      <div aria-hidden="true" className="h-64 w-full animate-pulse rounded-medium bg-surface" />
    );
  }

  return <OfflineNotAvailable locale={locale} />;
}
