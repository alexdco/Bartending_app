"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { GEAR_TOOLS, toggleGearItem, type GearTool } from "@bartendingapp/shared";
import { Text } from "@/components/text";
import { useSaveGear, useUserGear } from "./use-gear";

/**
 * Spec 0075 My gear, below the bottles on Pantry. Slice 1: the three tool
 * checkboxes. Glass families, "none", and the switch arrive in later slices.
 */
export function MyGearSection() {
  const t = useTranslations("gear");
  const headingId = useId();
  const toolsId = useId();
  const gear = useUserGear();
  const saveGear = useSaveGear();
  const tools = gear.data?.tools ?? null;

  const onToolChange = (tool: GearTool, checked: boolean) => {
    saveGear.mutate({ tools: toggleGearItem(tools, tool, checked, GEAR_TOOLS) });
  };

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-two">
      <Text variant="heading" as="h2" id={headingId}>
        {t("title")}
      </Text>

      <fieldset
        aria-labelledby={toolsId}
        disabled={gear.data === undefined}
        className="flex flex-col gap-one"
      >
        <legend id={toolsId} className="text-label text-text">
          {t("tools")}
        </legend>
        {GEAR_TOOLS.map((tool) => (
          <label key={tool} className="flex items-center gap-two">
            <input
              type="checkbox"
              className="h-five w-five accent-accent"
              checked={tools === null ? false : tools.includes(tool)}
              onChange={(event) => onToolChange(tool, event.target.checked)}
            />
            <Text variant="body" as="span">
              {t(`tool.${tool}`)}
            </Text>
          </label>
        ))}
      </fieldset>

      {saveGear.isError && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("saveFailed")}
        </Text>
      )}
    </section>
  );
}
