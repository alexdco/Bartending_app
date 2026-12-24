"use client";

import { useTranslations } from "next-intl";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import type { OnlyMyGearSurface } from "@bartendingapp/shared";
import { useGearEditor, useUserGear } from "./use-gear";
import { useOfflineLock } from "@/offline/use-is-offline";

/**
 * Spec 0075 AC-8: the "Only drinks I can make with my gear" chip on search
 * and drink ideas. Shown once tools are set (with tools null it would hide
 * nothing). Reads and writes the one stored only_my_gear, and works in
 * mocktails mode too (AC-15).
 */
export function GearFilterChip({ surface }: { readonly surface: OnlyMyGearSurface }) {
  const t = useTranslations("gear");
  const { data: gear } = useUserGear();
  const editor = useGearEditor();
  const offline = useOfflineLock();

  if (gear === undefined || gear.tools === null) return null;

  return (
    <div className="flex flex-col gap-one">
      <div className="flex flex-wrap gap-two">
        <Chip
          selected={gear.onlyMyGear}
          disabled={offline.locked}
          ariaLabel={offline.label}
          onSelectedChange={(selected) => editor.setOnlyMyGear(selected, surface)}
        >
          {t("onlyMyGear")}
        </Chip>
      </div>
      {editor.failed && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("saveFailed")}
        </Text>
      )}
    </div>
  );
}
