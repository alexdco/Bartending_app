import { Pressable, StyleSheet, Switch, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { useTranslation } from "react-i18next";
import {
  GEAR_TOOLS,
  GLASS_FAMILIES,
  toggleGearItem,
  type GearTool,
  type GlassFamily,
  type UserGear,
} from "@bartendingapp/shared";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useGearEditor, useUserGear } from "./use-gear";

interface GearCheckboxProps {
  readonly label: string;
  readonly hint?: string;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onChange: (checked: boolean) => void;
}

function GearCheckbox({ label, hint, checked, disabled, onChange }: GearCheckboxProps) {
  const theme = useTheme();
  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityLabel={label}
      accessibilityHint={hint}
      accessibilityState={{ checked, disabled }}
      disabled={disabled}
      onPress={() => onChange(!checked)}
      style={[styles.option, disabled && styles.disabled]}
    >
      <SymbolView
        name={
          checked
            ? { ios: "checkmark.square.fill", android: "check_box", web: "check_box" }
            : {
                ios: "square",
                android: "check_box_outline_blank",
                web: "check_box_outline_blank",
              }
        }
        size={22}
        tintColor={checked ? theme.accent : theme.textMuted}
      />
      <View style={styles.optionText}>
        <Text variant="body">{label}</Text>
        {hint !== undefined && (
          <Text variant="bodySmall" muted>
            {hint}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

interface GearGroupProps<T extends string> {
  readonly title: string;
  readonly items: readonly T[];
  /** null: not set (owns everything); []: owns none. */
  readonly group: readonly T[] | null;
  readonly disabled: boolean;
  readonly labelOf: (item: T) => string;
  /** undefined: no hint for that item. */
  readonly hintOf?: (item: T) => string | undefined;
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
  title,
  items,
  group,
  disabled,
  labelOf,
  hintOf,
  onChange,
}: GearGroupProps<T>) {
  const { t } = useTranslation();
  const isNone = group !== null && group.length === 0;

  return (
    <View style={styles.group}>
      <Text variant="label" accessibilityRole="header">
        {title}
      </Text>
      {group === null && (
        <Text variant="bodySmall" muted>
          {t("gear.unsetHint")}
        </Text>
      )}
      {items.map((item) => (
        <GearCheckbox
          key={item}
          label={labelOf(item)}
          hint={hintOf?.(item)}
          checked={group !== null && group.includes(item)}
          disabled={disabled}
          onChange={(checked) => onChange(toggleGearItem(group, item, checked, items))}
        />
      ))}
      <GearCheckbox
        label={t("gear.noneOfThese")}
        checked={isNone}
        disabled={disabled}
        onChange={(checked) => {
          if (checked) onChange([]);
        }}
      />
    </View>
  );
}

/**
 * Spec 0075 My gear, below the bottles on Pantry: the tool and glassware
 * groups and the "only my gear" switch.
 */
export function MyGearSection() {
  const { t } = useTranslation();
  const theme = useTheme();
  const gear = useUserGear();
  const editor = useGearEditor();
  const tools = gear.data?.tools ?? null;
  const glassFamilies = gear.data?.glassFamilies ?? null;
  const onlyMyGear = gear.data?.onlyMyGear ?? false;
  const loading = gear.data === undefined;
  // AC-4: with tools unset the switch would hide nothing.
  const switchDisabled = loading || tools === null;
  const showSwitchHint = tools === null && !loading;

  const update = (patch: Partial<Pick<UserGear, "tools" | "glassFamilies">>) =>
    editor.change((current) => ({ ...current, ...patch }));

  return (
    <View style={styles.section}>
      <Text variant="heading" accessibilityRole="header">
        {t("gear.title")}
      </Text>

      <GearGroup<GearTool>
        title={t("gear.tools")}
        items={GEAR_TOOLS}
        group={tools}
        disabled={loading}
        labelOf={(tool) => t(`gear.tool.${tool}`)}
        // Spec 0094 AC-5: a cobbler shaker's built in strainer counts.
        hintOf={(tool) => (tool === "strainer" ? t("gear.strainerHint") : undefined)}
        onChange={(next) => update({ tools: next })}
      />

      <GearGroup<GlassFamily>
        title={t("gear.glassware")}
        items={GLASS_FAMILIES}
        group={glassFamilies}
        disabled={loading}
        labelOf={(family) => t(`gear.family.${family}`)}
        hintOf={(family) => t(`gear.familyExamples.${family}`)}
        onChange={(next) => update({ glassFamilies: next })}
      />

      <View style={styles.switchRow}>
        <View style={styles.switchText}>
          <Text variant="body">{t("gear.onlyMyGear")}</Text>
          {showSwitchHint && (
            <Text variant="bodySmall" muted>
              {t("gear.switchHint")}
            </Text>
          )}
        </View>
        <Switch
          value={onlyMyGear}
          disabled={switchDisabled}
          onValueChange={(enabled) => editor.setOnlyMyGear(enabled, "my_gear")}
          accessibilityLabel={t("gear.onlyMyGear")}
          accessibilityHint={showSwitchHint ? t("gear.switchHint") : undefined}
        />
      </View>

      {editor.failed && (
        <Text
          variant="bodySmall"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{ color: theme.danger }}
        >
          {t("gear.saveFailed")}
        </Text>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.three,
    paddingTop: Spacing.five,
  },
  group: {
    gap: Spacing.one,
  },
  option: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.two,
    minHeight: 44,
    paddingVertical: Spacing.one,
  },
  optionText: {
    flex: 1,
  },
  disabled: {
    opacity: 0.5,
  },
  switchRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.three,
  },
  switchText: {
    flex: 1,
  },
});
