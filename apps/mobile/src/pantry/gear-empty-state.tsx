import { useTranslation } from "react-i18next";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { useGearEditor } from "./use-gear";

/**
 * Spec 0075 AC-11: shown in place of the no results copy when gear hid every
 * match. "Show all drinks" turns only_my_gear off; the save invalidates the
 * list, which refetches.
 */
export function GearEmptyState() {
  const { t } = useTranslation();
  const editor = useGearEditor();
  return (
    <EmptyState
      title={t("gear.emptyTitle")}
      action={
        <Button onPress={() => editor.setOnlyMyGear(false, "empty_state")}>
          {t("gear.showAll")}
        </Button>
      }
    />
  );
}
