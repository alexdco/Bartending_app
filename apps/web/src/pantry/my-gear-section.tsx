"use client";

import { useId, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import {
  GEAR_TOOLS,
  GLASS_FAMILIES,
  toggleGearItem,
  type GearTool,
  type GlassFamily,
  type UserGear,
} from "@bartendingapp/shared";
import { Text } from "@/components/text";
import { useGearEditor, useUserGear } from "./use-gear";
import { useOfflineLock } from "@/offline/use-is-offline";

interface GearGroupProps<T extends string> {
  readonly legend: string;
  readonly items: readonly T[];
  /** null: not set (owns everything); []: owns none. */
  readonly group: readonly T[] | null;
  readonly disabled: boolean;
  /** Spec 0086 AC-10: "Unavailable offline" while offline, read with the group. */
  readonly lockedLabel?: string;
  readonly renderLabel: (item: T) => ReactNode;
  readonly onChange: (next: readonly T[]) => void;
}

/**
 * One gear group (AC-4, AC-5): a checkbox per item plus "I have none of
 * these". Ticking an item in a null group starts it with that item;
 * unticking the last item leaves it empty, never null. "None" clears the
 * group to empty and is checked exactly when the group is empty; unticking it
 * changes nothing (tick an item instead), since there is no path back to unset.
 */
function GearGroup<T extends string>({
  legend,
  items,
  group,
  disabled,
  lockedLabel,
  renderLabel,
  onChange,
}: GearGroupProps<T>) {
  const t = useTranslations("gear");
  const legendId = useId();
  const lockedId = useId();
  const isNone = group !== null && group.length === 0;

  return (
    <fieldset
      aria-labelledby={lockedLabel ? `${legendId} ${lockedId}` : legendId}
      disabled={disabled || lockedLabel !== undefined}
      className="flex flex-col gap-one"
    >
      <legend id={legendId} className="text-label text-text">
        {legend}
      </legend>
      {lockedLabel && (
        <span id={lockedId} className="sr-only">
          {lockedLabel}
        </span>
      )}
      {group === null && (
        <Text variant="bodySmall" muted>
          {t("unsetHint")}
        </Text>
      )}
      {items.map((item) => (
        <label key={item} className="flex items-start gap-two">
          <input
            type="checkbox"
            className="mt-one h-five w-five shrink-0 accent-accent"
            checked={group !== null && group.includes(item)}
            onChange={(event) => onChange(toggleGearItem(group, item, event.target.checked, items))}
          />
          {renderLabel(item)}
        </label>
      ))}
      <label className="flex items-start gap-two">
        <input
          type="checkbox"
          className="mt-one h-five w-five shrink-0 accent-accent"
          checked={isNone}
          onChange={(event) => {
            if (event.target.checked) onChange([]);
          }}
        />
        <Text variant="body" as="span">
          {t("noneOfThese")}
        </Text>
      </label>
    </fieldset>
  );
}

/**
 * Spec 0075 My gear, below the bottles on Pantry: the tool and glassware
 * groups and the "only my gear" switch.
 */
export function MyGearSection() {
  const t = useTranslations("gear");
  const headingId = useId();
  const switchLabelId = useId();
  const switchHintId = useId();
  const gear = useUserGear();
  const editor = useGearEditor();
  const offline = useOfflineLock();
  const tools = gear.data?.tools ?? null;
  const glassFamilies = gear.data?.glassFamilies ?? null;
  const onlyMyGear = gear.data?.onlyMyGear ?? false;
  const loading = gear.data === undefined;
  // AC-4: with tools unset the switch would hide nothing.
  const switchDisabled = loading || tools === null || offline.locked;

  const update = (patch: Partial<Pick<UserGear, "tools" | "glassFamilies">>) =>
    editor.change((current) => ({ ...current, ...patch }));

  return (
    <section aria-labelledby={headingId} className="flex flex-col gap-three">
      <Text variant="heading" as="h2" id={headingId}>
        {t("title")}
      </Text>

      <GearGroup<GearTool>
        legend={t("tools")}
        items={GEAR_TOOLS}
        group={tools}
        disabled={loading}
        lockedLabel={offline.label}
        renderLabel={(tool) =>
          // Spec 0094 AC-5: a cobbler shaker's built in strainer counts, so
          // the strainer says so; the hint is inside the label, so it is read
          // with the checkbox.
          tool === "strainer" ? (
            <span className="flex flex-col">
              <Text variant="body" as="span">
                {t(`tool.${tool}`)}
              </Text>
              <Text variant="bodySmall" as="span" muted>
                {t("strainerHint")}
              </Text>
            </span>
          ) : (
            <Text variant="body" as="span">
              {t(`tool.${tool}`)}
            </Text>
          )
        }
        onChange={(next) => update({ tools: next })}
      />

      <GearGroup<GlassFamily>
        legend={t("glassware")}
        items={GLASS_FAMILIES}
        group={glassFamilies}
        disabled={loading}
        lockedLabel={offline.label}
        renderLabel={(family) => (
          <span className="flex flex-col">
            <Text variant="body" as="span">
              {t(`family.${family}`)}
            </Text>
            <Text variant="bodySmall" as="span" muted>
              {t(`familyExamples.${family}`)}
            </Text>
          </span>
        )}
        onChange={(next) => update({ glassFamilies: next })}
      />

      <div className="flex items-center justify-between gap-three">
        <div className="flex flex-col">
          <Text variant="body" as="span" id={switchLabelId}>
            {t("onlyMyGear")}
          </Text>
          {tools === null && !loading && (
            <Text variant="bodySmall" muted id={switchHintId}>
              {t("switchHint")}
            </Text>
          )}
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={onlyMyGear}
          aria-labelledby={offline.label ? undefined : switchLabelId}
          aria-label={offline.label}
          aria-describedby={tools === null && !loading ? switchHintId : undefined}
          disabled={switchDisabled}
          onClick={() => editor.setOnlyMyGear(!onlyMyGear, "my_gear")}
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
