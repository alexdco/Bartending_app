import type { ReactNode } from "react";
import { Pressable, StyleSheet, View } from "react-native";
import { SymbolView } from "expo-symbols";
import { useTranslation } from "react-i18next";
import {
  CONVERTIBLE_UNITS,
  unitLabel,
  type ConvertibleUnit,
  type GuidedChecklistRow,
  type GuidedStep,
  type GuidedTimer,
} from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import type { GuidedTimerControls } from "./use-guided-timer";

// The three kinds of guided screen (spec 0103 AC-4, AC-6, AC-13), matching
// web's guided-views.tsx. Type follows the device's text size setting (React
// Native scales text by default), and every control is at least 48 points.

/** The smallest touch target on a guided screen (AC-18). */
export const GUIDED_TARGET = 48;

/** Holding the big timer button this long resets it (AC-10). */
const LONG_PRESS_MS = 600;

export interface GuidedChecklistProps {
  readonly rows: readonly GuidedChecklistRow[];
  readonly checked: ReadonlySet<string>;
  readonly onToggle: (key: string) => void;
  readonly servings: number;
  readonly unit: ConvertibleUnit;
  readonly onUnitChange: (unit: ConvertibleUnit) => void;
  readonly showUnitToggle: boolean;
  /** "This recipe changed, so we started over" (AC-12), or null. */
  readonly notice: string | null;
  /** The mocktail label at the top (AC-14), or null. */
  readonly banner: ReactNode;
}

/** "Get ready" (AC-4): every row is an optional checkbox, with a counter and a unit toggle. */
export function GuidedChecklist({
  rows,
  checked,
  onToggle,
  servings,
  unit,
  onUnitChange,
  showUnitToggle,
  notice,
  banner,
}: GuidedChecklistProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const checkedCount = rows.filter((row) => checked.has(row.key)).length;

  return (
    <View style={styles.stack}>
      <View style={styles.heading}>
        <Text variant="display" accessibilityRole="header">
          {t("guidedMode.getReady")}
        </Text>
        {servings > 1 && (
          <Text variant="body" muted>
            {t("guidedMode.scaledFor", { count: servings })}
          </Text>
        )}
      </View>

      {notice && (
        <Text
          variant="body"
          accessibilityLiveRegion="polite"
          style={[styles.notice, { backgroundColor: theme.surfaceSelected }]}
        >
          {notice}
        </Text>
      )}

      {banner}

      {showUnitToggle && (
        <View style={styles.units} accessibilityLabel={t("guidedMode.unit")}>
          {CONVERTIBLE_UNITS.map((candidate) => (
            <Chip
              key={candidate}
              selected={unit === candidate}
              accessibilityRole="button"
              onSelectedChange={() => onUnitChange(candidate)}
            >
              {unitLabel(candidate, locale)}
            </Chip>
          ))}
        </View>
      )}

      <View style={styles.rows}>
        {rows.map((row) => {
          const isChecked = checked.has(row.key);
          const label =
            row.kind === "glass"
              ? t("guidedMode.glassRow", { glass: row.label })
              : row.displayAmount
                ? `${row.displayAmount} ${row.label}`
                : row.label;
          const note =
            row.mocktailNote === "no_swap"
              ? t("mocktail.noGoodSwap")
              : row.mocktailNote === "not_checked"
                ? t("mocktail.notCheckedYet")
                : null;
          return (
            <Pressable
              key={row.key}
              accessibilityRole="checkbox"
              accessibilityLabel={note ? `${label}. ${note}` : label}
              accessibilityState={{ checked: isChecked }}
              onPress={() => onToggle(row.key)}
              style={(state) => [
                styles.row,
                {
                  backgroundColor: isChecked ? theme.surfaceSelected : theme.surface,
                  borderColor: theme.borderSubtle,
                  opacity: state.pressed ? 0.85 : 1,
                },
              ]}
            >
              <SymbolView
                name={
                  isChecked
                    ? { ios: "checkmark.square.fill", android: "check_box", web: "check_box" }
                    : {
                        ios: "square",
                        android: "check_box_outline_blank",
                        web: "check_box_outline_blank",
                      }
                }
                size={26}
                tintColor={isChecked ? theme.accent : theme.textMuted}
              />
              <View style={styles.rowText}>
                <Text variant="subheading" style={styles.regular}>
                  {label}
                </Text>
                {note && (
                  <Text variant="body" muted>
                    {note}
                  </Text>
                )}
              </View>
            </Pressable>
          );
        })}
      </View>

      <Text variant="body" muted>
        {t("guidedMode.readyCount", { checked: checkedCount, total: rows.length })}
      </Text>
    </View>
  );
}

export interface GuidedStepViewProps {
  readonly step: GuidedStep;
  readonly total: number;
  readonly showChecklistHint: boolean;
  /** The timer, on the step that has one (AC-10). */
  readonly children?: ReactNode;
}

/** One step (AC-6): "Step n of total" and the step text in the display scale. */
export function GuidedStepView({ step, total, showChecklistHint, children }: GuidedStepViewProps) {
  const { t } = useTranslation();
  return (
    <View style={styles.stack}>
      <View style={styles.heading} accessible accessibilityRole="header">
        <Text variant="label" muted>
          {t("guidedMode.stepOf", { step: step.index, total })}
        </Text>
        <Text variant="display">{step.text}</Text>
      </View>
      {showChecklistHint && (
        <Text variant="body" muted>
          {t("guidedMode.checklistHint")}
        </Text>
      )}
      {children}
    </View>
  );
}

export type GuidedLogState =
  | { readonly kind: "idle" }
  | { readonly kind: "logging" }
  | { readonly kind: "logged" }
  | { readonly kind: "failed"; readonly message: string };

export interface GuidedFinishProps {
  readonly drinkName: string;
  /** Null hides Log it (a submission, or a version with no visible original). */
  readonly log: {
    readonly state: GuidedLogState;
    readonly ready: boolean;
    readonly onLog: () => void;
  } | null;
  readonly backLabel: string;
  readonly onBack: () => void;
  readonly onStartOver: () => void;
}

/** "Ready to serve" (AC-13), with Log it, the way back, and Start over. */
export function GuidedFinish({
  drinkName,
  log,
  backLabel,
  onBack,
  onStartOver,
}: GuidedFinishProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const logged = log?.state.kind === "logged";
  return (
    <View style={styles.stack}>
      <View style={styles.heading} accessible accessibilityRole="header">
        <Text variant="display">{t("guidedMode.readyToServe")}</Text>
        <Text variant="heading">{drinkName}</Text>
      </View>
      {log && (
        <View style={styles.logBlock}>
          <Button
            onPress={log.onLog}
            disabled={logged || log.state.kind === "logging" || !log.ready}
            style={styles.target}
          >
            {logged ? t("guidedMode.logged", { drink: drinkName }) : t("guidedMode.logIt")}
          </Button>
          {log.state.kind === "failed" && (
            <Text
              variant="bodySmall"
              accessibilityLiveRegion="polite"
              style={{ color: theme.danger }}
            >
              {log.state.message}
            </Text>
          )}
        </View>
      )}
      <View style={styles.actions}>
        <Button variant="secondary" onPress={onBack} style={styles.target}>
          {backLabel}
        </Button>
        <Button variant="secondary" onPress={onStartOver} style={styles.target}>
          {t("guidedMode.startOver")}
        </Button>
      </View>
    </View>
  );
}

export interface GuidedTimerControlProps {
  readonly timer: GuidedTimer;
  readonly controls: GuidedTimerControls;
}

/**
 * The timer on its step (AC-10): a large "Start {n} s timer" button. A tap
 * starts it, then pauses and resumes; a long press, or the separate Reset
 * button (for screen reader users), resets it. The remaining seconds and
 * running or paused state are in the button's label (AC-18).
 */
export function GuidedTimerControl({ timer, controls }: GuidedTimerControlProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { state, secondsLeft, toggle, reset } = controls;

  const label =
    state.status === "idle"
      ? t("guidedMode.timerStart", { seconds: timer.seconds })
      : state.status === "running"
        ? t("guidedMode.timerRunning", { seconds: secondsLeft })
        : state.status === "paused"
          ? t("guidedMode.timerPaused", { seconds: secondsLeft })
          : t("guidedMode.timerDone");
  const status =
    state.status === "running"
      ? t("guidedMode.timerStatusRunning", { seconds: secondsLeft })
      : state.status === "paused"
        ? t("guidedMode.timerStatusPaused", { seconds: secondsLeft })
        : null;

  return (
    <View style={styles.timer}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={status ?? label}
        accessibilityState={{ disabled: state.status === "done" }}
        disabled={state.status === "done"}
        onPress={toggle}
        onLongPress={reset}
        delayLongPress={LONG_PRESS_MS}
        style={(pressState) => [
          styles.timerButton,
          {
            backgroundColor: theme.accent,
            opacity: state.status === "done" ? 0.5 : pressState.pressed ? 0.85 : 1,
          },
        ]}
      >
        <Text variant="subheading" style={[styles.tabular, { color: theme.accentText }]}>
          {label}
        </Text>
      </Pressable>
      {status && (
        <Text variant="body" muted style={styles.tabular}>
          {status}
        </Text>
      )}
      {state.status !== "idle" && (
        <Button variant="secondary" onPress={reset} style={styles.target}>
          {t("guidedMode.timerReset")}
        </Button>
      )}
    </View>
  );
}

export interface GuidedTimerPillProps {
  readonly controls: GuidedTimerControls;
  readonly onJump: () => void;
}

/** A running, paused, or done timer, shown on every other step; a tap jumps back to it (AC-10). */
export function GuidedTimerPill({ controls, onJump }: GuidedTimerPillProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const { state, secondsLeft } = controls;
  if (state.status === "idle") {
    return null;
  }
  const done = state.status === "done";
  const text = done
    ? t("guidedMode.timerDone")
    : state.status === "paused"
      ? t("guidedMode.timerPillPaused", { seconds: secondsLeft })
      : t("guidedMode.timerPill", { seconds: secondsLeft });
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={t("guidedMode.timerPillLabel", { status: text })}
      onPress={onJump}
      style={[
        styles.pill,
        {
          backgroundColor: done ? theme.accent : theme.surface,
          borderColor: done ? theme.accent : theme.border,
        },
      ]}
    >
      <Text
        variant="label"
        style={[styles.tabular, { color: done ? theme.accentText : theme.text }]}
      >
        {`⏱ ${text}`}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  stack: {
    gap: Spacing.four,
  },
  heading: {
    gap: Spacing.one,
  },
  notice: {
    borderRadius: Radii.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    overflow: "hidden",
  },
  units: {
    flexDirection: "row",
    gap: Spacing.one,
  },
  rows: {
    gap: Spacing.two,
  },
  row: {
    minHeight: GUIDED_TARGET,
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    borderRadius: Radii.medium,
    borderWidth: 1,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  rowText: {
    flex: 1,
  },
  regular: {
    fontWeight: "400",
  },
  logBlock: {
    gap: Spacing.two,
    alignItems: "flex-start",
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  target: {
    minHeight: GUIDED_TARGET,
    minWidth: GUIDED_TARGET,
  },
  timer: {
    gap: Spacing.two,
    alignItems: "flex-start",
  },
  timerButton: {
    minHeight: 64,
    minWidth: 192,
    alignItems: "center",
    justifyContent: "center",
    borderRadius: Radii.medium,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.two,
  },
  tabular: {
    fontVariant: ["tabular-nums"],
  },
  pill: {
    minHeight: GUIDED_TARGET,
    alignSelf: "flex-start",
    justifyContent: "center",
    borderRadius: Radii.full,
    borderWidth: 1,
    paddingHorizontal: Spacing.four,
  },
});
