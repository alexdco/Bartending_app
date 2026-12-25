"use client";

import { useTranslations } from "next-intl";
import type { Locale } from "@bartendingapp/shared";
import { Text } from "@/components/text";
import { offlinePath } from "./sw-routes";
import { OfflineCoreLinks, OfflineLink } from "./offline-links";

/** Spec 0086 AC-6: a recipe this browser didn't save. Links back to the offline page, never a spinner. */
export function OfflineNotAvailable({ locale }: { locale: Locale }) {
  const t = useTranslations("offline");
  return (
    <section className="flex flex-col gap-four">
      <Text variant="display" as="h1">
        {t("notAvailableTitle")}
      </Text>
      <Text variant="body" muted>
        {t("notAvailableBody")}
      </Text>
      <div className="flex flex-wrap gap-two">
        <OfflineLink href={offlinePath(locale)}>{t("seeSaved")}</OfflineLink>
      </div>
      <OfflineCoreLinks locale={locale} />
    </section>
  );
}
