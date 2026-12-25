import { useState } from "react";
import { Modal, Platform, Pressable, StyleSheet, View } from "react-native";
import DateTimePicker, { type DateTimePickerEvent } from "@react-native-community/datetimepicker";
import { SymbolView } from "expo-symbols";
import type { TFunction } from "i18next";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import {
  MAX_BATCH_AGE_DAYS,
  SYRUP_STORAGE_ARTICLE,
  buildSyrupStorageLinkOpenedEvent,
  formatMadeOn,
  localDateFromIso,
  localToday,
  shiftIsoDate,
  syrupFreshness,
  syrupHasTypeChoice,
  validateMadeOn,
  type PantrySyrup,
  type SyrupKind,
  type SyrupState,
  type SyrupVariant,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { SegmentedControl } from "@/components/segmented-control";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useDeleteHomemadeBatch, useSetHomemadeBatch } from "./use-homemade-batch";

/** The rich option's label key: honey reads "Rich 2:1 or 3:1" (spec 0098 AC-3). */
const richVariantLabelKey = (kind: SyrupKind) =>
  kind === "honey" ? "homemadeSyrup.variant.richHoney" : "homemadeSyrup.variant.rich";

/** "Made today", "Made yesterday", or "Made N days ago" (spec 0082 AC-3). */
export const ageLabel = (t: TFunction, ageDays: number): string =>
  ageDays === 0
    ? t("homemadeSyrup.ageToday")
    : ageDays === 1
      ? t("homemadeSyrup.ageYesterday")
      : t("homemadeSyrup.age", { count: ageDays });

/** State shown as text and an icon, never by color alone (spec 0082 AC-3). */
export function SyrupStateIcon({ state, color }: { state: SyrupState; color: string }) {
  const name =
    state === "past"
      ? ({ ios: "exclamationmark.triangle.fill", android: "warning", web: "warning" } as const)
      : state === "use_soon"
        ? ({ ios: "clock", android: "schedule", web: "schedule" } as const)
        : ({ ios: "checkmark.circle", android: "check_circle", web: "check_circle" } as const);
  return <SymbolView name={name} size={16} tintColor={color} />;
}

export interface HomemadeSyrupTrackerProps {
  ingredientId: string;
  name: string;
  syrup: PantrySyrup;
  /** The device's local today, recomputed each render and on screen focus. */
  today: string;
}

/**
 * The pantry row's tracker (spec 0082 AC-1 to AC-4, AC-8): a quiet "Made it?
 * Add date" link with no batch, else the age, state, and window, where the
 * age opens the same editor prefilled.
 */
export function HomemadeSyrupTracker({
  ingredientId,
  name,
  syrup,
  today,
}: HomemadeSyrupTrackerProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [open, setOpen] = useState(false);
  const setBatch = useSetHomemadeBatch();
  const deleteBatch = useDeleteHomemadeBatch();
  const { batch, kind } = syrup;
  const pending = setBatch.isPending || deleteBatch.isPending;
  const freshness = batch ? syrupFreshness(batch.madeOn, kind, batch.variant, today) : null;

  const save = (madeOn: string, variant: SyrupVariant) => {
    setOpen(false);
    deleteBatch.reset();
    setBatch.mutate({
      ingredientId,
      kind,
      madeOn,
      variant,
      action: batch ? "edit" : "set",
      surface: "row",
    });
  };

  const untrack = () => {
    setOpen(false);
    setBatch.reset();
    deleteBatch.mutate({ ingredientId, kind });
  };

  return (
    <View style={styles.tracker}>
      {batch && freshness ? (
        <View style={styles.statusLine}>
          <Pressable
            accessibilityRole="button"
            accessibilityLabel={`${ageLabel(t, freshness.ageDays)}. ${t("homemadeSyrup.editLabel", { name })}`}
            disabled={pending}
            hitSlop={8}
            onPress={() => setOpen(true)}
          >
            <Text variant="bodySmall" style={[styles.link, pending && styles.disabled]}>
              {ageLabel(t, freshness.ageDays)}
            </Text>
          </Pressable>
          <View style={styles.state}>
            <SyrupStateIcon
              state={freshness.state}
              color={freshness.state === "past" ? theme.danger : theme.text}
            />
            <Text
              variant="label"
              style={freshness.state === "past" ? { color: theme.danger } : undefined}
            >
              {t(`homemadeSyrup.state.${freshness.state}`)}
            </Text>
          </View>
          <Text variant="bodySmall" muted>
            {t("homemadeSyrup.window", { count: freshness.windowDays })}
          </Text>
        </View>
      ) : (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("homemadeSyrup.addDateLabel", { name })}
          disabled={pending}
          hitSlop={8}
          onPress={() => setOpen(true)}
          style={styles.addLink}
        >
          <Text variant="bodySmall" muted style={[styles.link, pending && styles.disabled]}>
            {t("homemadeSyrup.addDate")}
          </Text>
        </Pressable>
      )}
      {setBatch.isError && (
        <Text variant="bodySmall" accessibilityLiveRegion="polite" style={{ color: theme.danger }}>
          {t("homemadeSyrup.saveFailed")}
        </Text>
      )}
      {deleteBatch.isError && (
        <Text variant="bodySmall" accessibilityLiveRegion="polite" style={{ color: theme.danger }}>
          {t("homemadeSyrup.untrackFailed")}
        </Text>
      )}

      <Modal visible={open} transparent animationType="slide" onRequestClose={() => setOpen(false)}>
        <Pressable style={styles.overlay} onPress={() => setOpen(false)}>
          <Pressable
            style={[styles.sheet, { backgroundColor: theme.surface, borderColor: theme.border }]}
            onPress={() => undefined}
          >
            {/* Mounted on each open, so the draft starts from the stored batch or today. */}
            {open && (
              <BatchEditor
                kind={kind}
                initialMadeOn={batch?.madeOn ?? today}
                initialVariant={batch?.variant ?? "standard"}
                tracked={batch !== null}
                onSave={save}
                onUntrack={untrack}
                onCancel={() => setOpen(false)}
              />
            )}
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
}

interface BatchEditorProps {
  kind: SyrupKind;
  initialMadeOn: string;
  initialVariant: SyrupVariant;
  tracked: boolean;
  onSave: (madeOn: string, variant: SyrupVariant) => void;
  onUntrack: () => void;
  onCancel: () => void;
}

/** AC-2: the native picker bounded to today − 365 and local today. */
function BatchEditor({
  kind,
  initialMadeOn,
  initialVariant,
  tracked,
  onSave,
  onUntrack,
  onCancel,
}: BatchEditorProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const [madeOn, setMadeOn] = useState(initialMadeOn);
  const [variant, setVariant] = useState<SyrupVariant>(initialVariant);
  // Android shows the picker as a dialog on demand; iOS shows it inline.
  const [pickerOpen, setPickerOpen] = useState(Platform.OS === "ios");
  const today = localToday(new Date());
  const validation = validateMadeOn(madeOn, today);
  const valid = validation === "ok";
  const pickerValue = localDateFromIso(madeOn) ?? new Date();
  const router = useRouter();

  // Close the sheet first, so the article isn't pushed underneath the modal.
  const openStorageArticle = () => {
    const event = buildSyrupStorageLinkOpenedEvent({ kind, platform: "mobile" });
    track(event.name, event.properties);
    onCancel();
    router.push({
      pathname: "/learn/[category]/[id]",
      params: { category: SYRUP_STORAGE_ARTICLE.category, id: SYRUP_STORAGE_ARTICLE.id },
    });
  };

  const onPick = (event: DateTimePickerEvent, picked?: Date) => {
    if (Platform.OS === "android") {
      setPickerOpen(false);
    }
    if (event.type === "set" && picked) {
      setMadeOn(localToday(picked));
    }
  };

  return (
    <View style={styles.editor}>
      <Text variant="heading" accessibilityRole="header">
        {t("homemadeSyrup.editorTitle")}
      </Text>
      <View style={styles.field}>
        <Text variant="label">{t("homemadeSyrup.madeOn")}</Text>
        {Platform.OS === "android" && (
          <Button
            variant="secondary"
            accessibilityLabel={`${t("homemadeSyrup.madeOn")}, ${formatMadeOn(madeOn, locale)}`}
            onPress={() => setPickerOpen(true)}
            style={styles.start}
          >
            {formatMadeOn(madeOn, locale)}
          </Button>
        )}
        {pickerOpen && (
          <DateTimePicker
            value={pickerValue}
            mode="date"
            display={Platform.OS === "ios" ? "compact" : "default"}
            minimumDate={localDateFromIso(shiftIsoDate(today, -MAX_BATCH_AGE_DAYS)) ?? undefined}
            maximumDate={localDateFromIso(today) ?? undefined}
            accessibilityLabel={t("homemadeSyrup.madeOn")}
            onChange={onPick}
            style={styles.start}
          />
        )}
        {!valid && (
          <Text
            variant="bodySmall"
            accessibilityLiveRegion="polite"
            style={{ color: theme.danger }}
          >
            {t(`homemadeSyrup.dateError.${validation}`)}
          </Text>
        )}
      </View>
      {/* Spec 0098 AC-3: the type choice shows for every kind with a rich variant. */}
      {syrupHasTypeChoice(kind) && (
        <View style={styles.field}>
          <Text variant="label" importantForAccessibility="no" accessibilityElementsHidden>
            {t("homemadeSyrup.type")}
          </Text>
          <SegmentedControl
            label={t("homemadeSyrup.type")}
            value={variant}
            onValueChange={setVariant}
            options={[
              { value: "standard", label: t("homemadeSyrup.variant.standard") },
              { value: "rich", label: t(richVariantLabelKey(kind)) },
            ]}
          />
        </View>
      )}
      {/* Spec 0098 AC-8, AC-11: where the windows come from. */}
      <Pressable
        accessibilityRole="link"
        accessibilityLabel={t("homemadeSyrup.storageLink")}
        hitSlop={8}
        onPress={openStorageArticle}
        style={styles.start}
      >
        <Text variant="bodySmall" muted style={styles.link}>
          {t("homemadeSyrup.storageLink")}
        </Text>
      </Pressable>
      <View style={styles.buttons}>
        <Button disabled={!valid} onPress={() => onSave(madeOn, variant)}>
          {t("homemadeSyrup.save")}
        </Button>
        <Button variant="secondary" onPress={onCancel}>
          {t("common.cancel")}
        </Button>
      </View>
      {tracked && (
        <Pressable accessibilityRole="button" hitSlop={8} onPress={onUntrack} style={styles.start}>
          <Text variant="bodySmall" muted style={styles.link}>
            {t("homemadeSyrup.notHomemade")}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  tracker: {
    gap: Spacing.one,
  },
  statusLine: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    columnGap: Spacing.two,
    rowGap: Spacing.half,
  },
  state: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.half,
  },
  link: {
    textDecorationLine: "underline",
  },
  disabled: {
    opacity: 0.5,
  },
  addLink: {
    alignSelf: "flex-start",
    minHeight: 24,
    justifyContent: "center",
  },
  overlay: {
    flex: 1,
    justifyContent: "flex-end",
    backgroundColor: "rgba(0, 0, 0, 0.4)",
  },
  sheet: {
    borderWidth: 1,
    borderTopLeftRadius: Radii.large,
    borderTopRightRadius: Radii.large,
    padding: Spacing.four,
    paddingBottom: Spacing.six,
  },
  editor: {
    gap: Spacing.three,
  },
  field: {
    gap: Spacing.one,
  },
  buttons: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  start: {
    alignSelf: "flex-start",
  },
});
