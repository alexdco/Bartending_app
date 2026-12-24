"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { useGearEditor } from "./use-gear";
import { useOfflineLock } from "@/offline/use-is-offline";

/**
 * Spec 0075 AC-11: shown in place of the no results copy when gear hid every
 * match. "Show all drinks" turns only_my_gear off; the save invalidates the
 * list, which refetches.
 */
export function GearEmptyState() {
  const t = useTranslations("gear");
  const editor = useGearEditor();
  const offline = useOfflineLock();
  return (
    <EmptyState
      title={t("emptyTitle")}
      action={
        <Button
          disabled={offline.locked}
          aria-label={offline.label}
          onClick={() => editor.setOnlyMyGear(false, "empty_state")}
        >
          {t("showAll")}
        </Button>
      }
    />
  );
}
