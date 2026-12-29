"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { Card } from "@/components/card";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { useMyCreatorPage, useSetCreatorPageHidden } from "./use-creator-page";

/**
 * Spec 0110 AC-5, AC-7, AC-18: the account page's Creator page section,
 * shown only to someone with a creator page. One switch (on = public), the
 * status line, and a link to the page. A failed save reverts the switch and
 * says so under it.
 */
export function CreatorPageSection() {
  const t = useTranslations("creators");
  const mine = useMyCreatorPage();
  const save = useSetCreatorPageHidden();
  const labelId = useId();

  // AC-7: no section for someone without a page, and none while loading, so
  // most people never see one flash in.
  if (mine.isPending || mine.data === null) return null;

  if (mine.isError) {
    return (
      <Card>
        <div className="flex flex-col gap-two">
          <Text variant="heading" as="h2">
            {t("sectionHeading")}
          </Text>
          <Text variant="bodySmall" muted>
            {t("loadMineError")}
          </Text>
        </div>
      </Card>
    );
  }

  const page = mine.data;
  const isPublic = !page.hidden;

  return (
    <Card>
      <div className="flex flex-col gap-three">
        <Text variant="heading" as="h2">
          {t("sectionHeading")}
        </Text>
        <div className="flex items-center justify-between gap-three">
          <Text variant="label" as="span" id={labelId}>
            {t("showSwitch")}
          </Text>
          <button
            type="button"
            role="switch"
            aria-checked={isPublic}
            aria-labelledby={labelId}
            disabled={save.isPending}
            onClick={() => save.mutate(isPublic)}
            className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
              isPublic ? "bg-accent" : "bg-border"
            }`}
          >
            <span
              aria-hidden="true"
              className={`inline-block h-5 w-5 rounded-full bg-surface shadow transition-transform ${
                isPublic ? "translate-x-6" : "translate-x-1"
              }`}
            />
          </button>
        </div>
        <Text variant="bodySmall" muted aria-live="polite">
          {t(`status.${page.status}`)}
        </Text>
        {save.isError && (
          <Text variant="bodySmall" className="text-danger" role="alert">
            {t("saveError")}
          </Text>
        )}
        <Link href={`/creators/${page.publicId}`} className="w-fit underline hover:text-text">
          {t("viewMyPage")}
        </Link>
      </div>
    </Card>
  );
}
