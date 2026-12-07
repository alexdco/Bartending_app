"use client";

import { useSyncExternalStore } from "react";
import { useTranslations } from "next-intl";
import { Text } from "@/components/text";
import { OfflineLinks } from "./offline-links";
import { OfflineQuickBuildView } from "./offline-quick-build-view";
import { OfflineRecipeView } from "./offline-recipe-view";
import { resolveOfflineView } from "./resolve-offline-view";

const subscribeNever = () => () => {};

/**
 * The address bar path, read only after mount: the server and the first
 * client render see null and draw the same skeleton, so a shell served at
 * another URL hydrates cleanly (spec 0086, Offline page rendering).
 */
function useAddressBarPath(): string | null {
  return useSyncExternalStore(
    subscribeNever,
    () => window.location.pathname,
    () => null,
  );
}

function OfflineSkeleton() {
  return <div aria-hidden="true" className="h-64 w-full animate-pulse rounded-medium bg-surface" />;
}

export function OfflinePageClient() {
  const t = useTranslations("offline");
  const path = useAddressBarPath();

  if (path === null) return <OfflineSkeleton />;

  const view = resolveOfflineView(path);

  if (view.view === "recipe") return <OfflineRecipeView id={view.id} locale={view.locale} />;

  if (view.view === "quickBuild") {
    return <OfflineQuickBuildView kind={view.kind} id={view.id} locale={view.locale} />;
  }

  return (
    <section className="flex flex-col gap-four">
      <Text variant="display" as="h1">
        {t("heading")}
      </Text>
      <Text variant="body" muted>
        {t("intro")}
      </Text>
      <OfflineLinks locale={view.locale} />
    </section>
  );
}
