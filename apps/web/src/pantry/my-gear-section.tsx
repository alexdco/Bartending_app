"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { GEAR_TOOLS, toggleGearItem, type GearTool } from "@bartendingapp/shared";
import { Text } from "@/components/text";
import { useGearEditor, useUserGear } from "./use-gear";

/**
 * Spec 0075 My gear, below the bottles on Pantry: the tool checkboxes and
 * the "only my gear" switch. Glass families and "none" arrive in slice 4.
 */
export function MyGearSection() {
  const t = useTranslations("gear");
  const headingId = useId();
  const toolsId = useId();
  const switchLabelId = useId();
  const switchHintId = useId();
  const gear = useUserGear();
  const editor = useGearEditor();
  const tools = gear.data?.tools ?? null;
  const onlyMyGear = gear.data?.onlyMyGear ?? false;
  // AC-4: with tools unset the switch would hide nothing.
  const switchDisabled = gear.data === undefined || tools === null;

  const onToolChange = (tool: GearTool, checked: boolean) => {
    editor.change((current) => ({
      ...current,
      tools: toggleGearItem(current.tools, tool, checked, GEAR_TOOLS),
    }));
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

      <div className="flex items-center justify-between gap-three">
        <div className="flex flex-col">
          <Text variant="body" as="span" id={switchLabelId}>
            {t("onlyMyGear")}
          </Text>
          {tools === null && gear.data !== undefined && (
            <Text variant="bodySmall" muted id={switchHintId}>
              {t("switchHint")}
            </Text>
          )}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={onlyMyGear}
          aria-labelledby={switchLabelId}
          aria-describedby={tools === null ? switchHintId : undefined}
          disabled={switchDisabled}
          onClick={() => editor.setOnlyMyGear(!onlyMyGear)}
          className={`relative inline-flex h-7 w-12 shrink-0 items-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus ${
            onlyMyGear ? "bg-accent" : "bg-border"
          }`}
        >
          <span
            aria-hidden="true"
            className={`inline-block h-5 w-5 rounded-full bg-surface shadow transition-transform ${
              onlyMyGear ? "translate-x-6" : "translate-x-1"
            }`}
          />
        </button>
      </div>

      {editor.failed && (
        <Text variant="bodySmall" className="text-danger" role="alert">
          {t("saveFailed")}
        </Text>
      )}
    </section>
  );
}
