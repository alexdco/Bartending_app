"use client";

import { useTranslations } from "next-intl";
import { useIsOffline } from "./use-is-offline";

/**
 * Spec 0086 AC-9: the slim "You're offline" strip on every page. The status
 * region is always in the page, empty while online, so screen readers
 * announce the text when it appears.
 */
export function OfflineBanner() {
  const t = useTranslations("offline");
  const offline = useIsOffline();

  return (
    <div role="status" className="print:hidden">
      {offline && (
        <p className="border-b border-border bg-surface px-four py-one text-center text-label text-text">
          {t("banner")}
        </p>
      )}
    </div>
  );
}
