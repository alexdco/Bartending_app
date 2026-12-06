"use client";

import { useTranslations } from "next-intl";
import type { Locale } from "@bartendingapp/shared";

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

export function OfflineLinks({ locale }: { locale: Locale }) {
  const t = useTranslations("offline");
  const tNav = useTranslations("nav");
  return (
    <nav aria-label={t("savedLinks")} className="flex flex-wrap gap-two">
      <OfflineLink href={`/${locale}/favorites`}>{tNav("favorites")}</OfflineLink>
      <OfflineLink href={`/${locale}/pantry`}>{tNav("pantry")}</OfflineLink>
    </nav>
  );
}
