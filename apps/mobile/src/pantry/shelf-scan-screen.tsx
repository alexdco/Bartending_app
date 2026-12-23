import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  buildShelfScanCompletedEvent,
  buildShelfScanFailedEvent,
  buildShelfScanItemsAddedEvent,
  buildShelfScanReview,
  GenerateDrinkIdeaError,
  initialShelfScanSelection,
  mapUnmatchedShelfScanRow,
  shelfScanAddedCounts,
  shelfScanCompletedCounts,
  shelfScanFailedReason,
  type Locale,
  type ShelfScanMapping,
  type ShelfScanReviewRow,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { useSession } from "@/auth/use-session";
import { Button } from "@/components/button";
import { CloseButton } from "@/components/close-button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useCloseGuard } from "@/navigation/use-close-guard";
import { ShelfScanUnmatchedRow } from "./shelf-scan-unmatched-row";
import { usePantry } from "./use-pantry";
import {
  pickShelfPhoto,
  shrinkPhoto,
  useAddPantryItems,
  useScanShelf,
  type PhotoSource,
} from "./use-shelf-scan";

/** The client review flow (spec 0074 State transitions); never persisted. */
type ScanState =
  | { readonly step: "picking"; readonly cameraDenied: boolean }
  | { readonly step: "processing" }
  | { readonly step: "scanning" }
  | {
      readonly step: "review";
      readonly rows: readonly ShelfScanReviewRow[];
      readonly selected: ReadonlySet<string>;
      /** Matches left off in mocktails only mode (AC-10). */
      readonly hiddenCount: number;
    }
  | { readonly step: "empty"; readonly hiddenCount: number }
  | { readonly step: "limited"; readonly resetsAt: string | undefined }
  | { readonly step: "error" }
  | { readonly step: "bad_image" }
  | { readonly step: "process_failed" }
  | { readonly step: "done"; readonly count: number };

const PICKING: ScanState = { step: "picking", cameraDenied: false };

function formatResetTime(resetsAt: string | undefined, locale: Locale): string | null {
  if (resetsAt === undefined) return null;
  const date = new Date(resetsAt);
  return Number.isNaN(date.getTime()) ? null : date.toLocaleString(locale);
}

function failureState(error: unknown): ScanState {
  if (error instanceof GenerateDrinkIdeaError) {
    if (error.reason === "quota_exceeded") return { step: "limited", resetsAt: error.resetsAt };
    if (error.reason === "bad_image") return { step: "bad_image" };
  }
  return { step: "error" };
}

/** Spec 0074 AC-14: one event for each review, empty, or error state shown. */
function trackShown(next: ScanState, rows: readonly ShelfScanReviewRow[]): void {
  if (next.step === "review" || next.step === "empty") {
    const event = buildShelfScanCompletedEvent(shelfScanCompletedCounts(rows, next.hiddenCount));
    track(event.name, event.properties);
  } else if (
    next.step === "limited" ||
    next.step === "error" ||
    next.step === "bad_image" ||
    next.step === "process_failed"
  ) {
    const event = buildShelfScanFailedEvent({ reason: shelfScanFailedReason(next.step) });
    track(event.name, event.properties);
  }
}

/**
 * Snap your bottles on mobile (spec 0074): take or choose a shelf photo,
 * shrink it on the device, scan it, and review the proposed bottles. The scan
 * result lives only in this screen's state; nothing reaches the pantry until
 * Add (AC-6).
 */
export function ShelfScanScreen() {
  const theme = useTheme();
  const router = useRouter();
  const { t } = useTranslation();
  const locale = useActiveLocale();
  const { isLinked, isLoading: sessionLoading } = useSession();
  const pantry = usePantry();
  const scan = useScanShelf();
  const addItems = useAddPantryItems();
  const busyRef = useRef(false);
  const addingRef = useRef(false);
  const [state, setState] = useState<ScanState>(PICKING);

  const isBusy = state.step === "processing" || state.step === "scanning";

  // Spec 0104: no closing while a photo is read or results are added (AC-7);
  // unadded results ask first, since the scan already used one (AC-6). The
  // review list's Cancel goes through router.back(), so it asks too.
  const closeGuard = useCloseGuard({
    busy: isBusy || addItems.isPending,
    dirty: state.step === "review",
    prompt: {
      title: t("pantry.scan.discardResults"),
      keep: t("pantry.scan.keepReviewing"),
      discard: t("common.discard"),
    },
  });

  const pantryIds = new Set((pantry.data ?? []).map((item) => item.ingredientId));

  const resetTime = state.step === "limited" ? formatResetTime(state.resetsAt, locale) : null;
  const failureMessage =
    state.step === "limited"
      ? resetTime === null
        ? t("pantry.scan.limitNoTime")
        : t("pantry.scan.limit", { time: resetTime })
      : state.step === "error"
        ? t("pantry.scan.error")
        : state.step === "bad_image"
          ? t("pantry.scan.badImage")
          : state.step === "process_failed"
            ? t("pantry.scan.processFailed")
            : null;

  const statusMessage =
    state.step === "processing"
      ? t("pantry.scan.processing")
      : state.step === "scanning"
        ? t("pantry.scan.scanning")
        : state.step === "empty"
          ? t("pantry.scan.empty")
          : state.step === "done"
            ? t("pantry.scan.added", { count: state.count })
            : failureMessage;

  // iOS ignores live regions, so status changes are announced directly too.
  useEffect(() => {
    if (statusMessage !== null) AccessibilityInfo.announceForAccessibility(statusMessage);
  }, [statusMessage]);

  const runScan = async (source: PhotoSource) => {
    // A second tap while one is running sends nothing (AC-7 guard).
    if (busyRef.current) return;
    busyRef.current = true;
    try {
      const picked = await pickShelfPhoto(source);
      if (picked.error !== null) {
        setState({ step: "picking", cameraDenied: picked.error === "camera_denied" });
        return;
      }

      setState({ step: "processing" });
      const photo = await shrinkPhoto(picked.asset);
      if (photo.error !== null) {
        const next: ScanState = { step: "process_failed" };
        setState(next);
        trackShown(next, []);
        return;
      }

      setState({ step: "scanning" });
      try {
        const result = await scan.mutateAsync(photo.data);
        const rows = buildShelfScanReview(result, pantryIds);
        const { hiddenCount } = result;
        const next: ScanState =
          rows.length === 0
            ? { step: "empty", hiddenCount }
            : { step: "review", rows, selected: initialShelfScanSelection(rows), hiddenCount };
        setState(next);
        trackShown(next, rows);
      } catch (error) {
        const next = failureState(error);
        setState(next);
        trackShown(next, []);
      }
    } finally {
      busyRef.current = false;
    }
  };

  const toggle = (ingredientId: string) => {
    if (state.step !== "review") return;
    const selected = new Set(state.selected);
    if (selected.has(ingredientId)) selected.delete(ingredientId);
    else selected.add(ingredientId);
    setState({ ...state, selected });
  };

  const map = (key: string, ingredient: ShelfScanMapping) => {
    if (state.step !== "review") return;
    setState({ ...state, ...mapUnmatchedShelfScanRow(state, key, ingredient, pantryIds) });
  };

  const add = () => {
    // isPending lands a render late, so a double tap is stopped by the ref.
    if (state.step !== "review" || state.selected.size === 0 || addingRef.current) return;
    addingRef.current = true;
    const ids = [...state.selected];
    const counts = shelfScanAddedCounts(state.rows, state.selected);
    addItems.mutate(ids, {
      onSuccess: () => {
        const event = buildShelfScanItemsAddedEvent(counts);
        track(event.name, event.properties);
        setState({ step: "done", count: ids.length });
      },
      onSettled: () => {
        addingRef.current = false;
      },
    });
  };

  const retry = () => {
    addItems.reset();
    setState(PICKING);
  };

  const pickButtons = (
    <View style={styles.actions}>
      <Button onPress={() => void runScan("camera")} disabled={!pantry.isSuccess || isBusy}>
        {t("pantry.scan.takePhoto")}
      </Button>
      <Button
        variant="secondary"
        onPress={() => void runScan("library")}
        disabled={!pantry.isSuccess || isBusy}
      >
        {t("pantry.scan.choosePhoto")}
      </Button>
    </View>
  );

  const tips = (
    <View style={styles.tips}>
      <Text variant="bodySmall">{t("pantry.scan.tipsTitle")}</Text>
      {(["tipLight", "tipLabels", "tipOneShelf"] as const).map((tip) => (
        <Text key={tip} variant="bodySmall" muted>
          {`• ${t(`pantry.scan.${tip}`)}`}
        </Text>
      ))}
    </View>
  );

  const hiddenNote = (hiddenCount: number) =>
    hiddenCount > 0 && (
      <Text variant="bodySmall" muted>
        {t("pantry.scan.hiddenMocktails", { count: hiddenCount })}
      </Text>
    );

  const body = () => {
    if (sessionLoading) {
      return (
        <View style={styles.centered}>
          <Spinner />
        </View>
      );
    }

    // AC-2: a guest gets the sign in prompt and no request is ever sent.
    if (!isLinked) {
      return (
        <View style={styles.section}>
          <Text variant="body">{t("pantry.scan.signIn")}</Text>
          {/* Spec 0104 AC-10: Account opens over where you came from, not
              inside the modal. */}
          <Button
            onPress={() =>
              closeGuard.leave(() => {
                router.back();
                router.push("/account");
              })
            }
          >
            {t("account.signIn")}
          </Button>
        </View>
      );
    }

    switch (state.step) {
      case "picking":
        return (
          <View style={styles.section}>
            {tips}
            {state.cameraDenied && (
              <Text variant="bodySmall" accessibilityRole="alert" style={{ color: theme.danger }}>
                {t("pantry.scan.cameraDenied")}
              </Text>
            )}
            {pickButtons}
          </View>
        );

      case "processing":
      case "scanning":
        // Scanning can't be cancelled: the slot is already spent.
        return (
          <View style={styles.centered}>
            <Spinner label={statusMessage ?? undefined} />
            <Text variant="body" accessibilityLiveRegion="polite">
              {statusMessage}
            </Text>
          </View>
        );

      case "empty":
        return (
          <View style={styles.section}>
            <View accessibilityLiveRegion="polite" style={styles.section}>
              <Text variant="body">{t("pantry.scan.empty")}</Text>
              {hiddenNote(state.hiddenCount)}
            </View>
            {tips}
            {pickButtons}
          </View>
        );

      case "limited":
      case "error":
      case "bad_image":
      case "process_failed":
        return (
          <View style={styles.section}>
            <Text variant="body" accessibilityRole="alert">
              {failureMessage}
            </Text>
            {state.step === "limited" ? (
              <Button variant="secondary" onPress={() => router.back()}>
                {t("pantry.scan.close")}
              </Button>
            ) : (
              <Button onPress={retry}>{t("pantry.scan.tryAgain")}</Button>
            )}
          </View>
        );

      case "done":
        return (
          <View style={styles.section}>
            <Text variant="body" accessibilityLiveRegion="polite">
              {statusMessage}
            </Text>
            <Button onPress={() => router.back()}>{t("pantry.scan.done")}</Button>
          </View>
        );

      case "review":
        return (
          <>
            <ScrollView contentContainerStyle={styles.list} keyboardShouldPersistTaps="handled">
              {hiddenNote(state.hiddenCount)}
              {state.rows.map((row) =>
                row.kind === "unmatched" ? (
                  <ShelfScanUnmatchedRow
                    key={row.key}
                    seen={row.seen}
                    disabled={addItems.isPending}
                    onMap={(ingredient) => map(row.key, ingredient)}
                  />
                ) : (
                  <ReviewRow
                    key={row.key}
                    row={row}
                    checked={row.kind === "match" && state.selected.has(row.ingredientId)}
                    disabled={row.kind === "in_pantry" || addItems.isPending}
                    onToggle={() => toggle(row.ingredientId)}
                  />
                ),
              )}
            </ScrollView>
            <View style={[styles.footer, { borderColor: theme.border }]}>
              {addItems.isError && (
                <Text variant="bodySmall" accessibilityRole="alert" style={{ color: theme.danger }}>
                  {t("pantry.scan.addFailed")}
                </Text>
              )}
              <View style={styles.footerButtons}>
                <Button
                  variant="secondary"
                  onPress={() => router.back()}
                  disabled={addItems.isPending}
                >
                  {t("common.cancel")}
                </Button>
                <Button onPress={add} disabled={state.selected.size === 0 || addItems.isPending}>
                  {addItems.isPending
                    ? t("pantry.scan.adding")
                    : t("pantry.scan.add", { count: state.selected.size })}
                </Button>
              </View>
            </View>
          </>
        );
    }
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <View style={styles.header}>
        {!isBusy && <CloseButton />}
        <Text variant="display" accessibilityRole="header">
          {t("pantry.scan.title")}
        </Text>
      </View>
      {body()}
    </SafeAreaView>
  );
}

interface ReviewRowProps {
  readonly row: Exclude<ShelfScanReviewRow, { kind: "unmatched" }>;
  readonly checked: boolean;
  readonly disabled: boolean;
  readonly onToggle: () => void;
}

/** A matched or already owned bottle, as a labelled checkbox (AC-3, AC-4, AC-15). */
function ReviewRow({ row, checked, disabled, onToggle }: ReviewRowProps) {
  const theme = useTheme();
  const { t } = useTranslation();

  return (
    <Pressable
      accessibilityRole="checkbox"
      accessibilityState={{ checked, disabled }}
      accessibilityLabel={t("pantry.scan.checkboxLabel", { ingredient: row.name })}
      accessibilityHint={row.kind === "in_pantry" ? t("pantry.scan.inPantry") : undefined}
      disabled={disabled}
      onPress={onToggle}
      style={[styles.row, { borderColor: theme.border, backgroundColor: theme.surface }]}
    >
      <View
        style={[
          styles.box,
          {
            borderColor: checked ? theme.accent : theme.border,
            backgroundColor: checked ? theme.accent : "transparent",
            opacity: disabled ? 0.5 : 1,
          },
        ]}
      >
        {checked && <Text style={{ color: theme.accentText }}>{"✓"}</Text>}
      </View>
      <View style={styles.rowText}>
        <Text variant="body">{row.name}</Text>
        {row.seen !== "" && (
          <Text variant="bodySmall" muted>
            {row.seen}
          </Text>
        )}
        {row.kind === "match" && !row.confident && (
          <Text
            variant="label"
            style={[styles.badge, { backgroundColor: theme.surfaceSelected, color: theme.text }]}
          >
            {t("pantry.scan.notSure")}
          </Text>
        )}
        {row.kind === "in_pantry" && (
          <Text variant="bodySmall" muted>
            {t("pantry.scan.inPantry")}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    gap: Spacing.three,
    padding: Spacing.four,
  },
  section: {
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
  },
  actions: {
    gap: Spacing.two,
  },
  tips: {
    gap: Spacing.one,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.three,
    paddingVertical: Spacing.six,
  },
  list: {
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
  },
  row: {
    flexDirection: "row",
    alignItems: "flex-start",
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    minHeight: 44,
  },
  box: {
    width: 24,
    height: 24,
    marginTop: 2,
    borderWidth: 2,
    borderRadius: 4,
    alignItems: "center",
    justifyContent: "center",
  },
  rowText: {
    flex: 1,
    gap: 2,
  },
  badge: {
    alignSelf: "flex-start",
    borderRadius: 9999,
    paddingHorizontal: Spacing.two,
    overflow: "hidden",
  },
  footer: {
    gap: Spacing.two,
    borderTopWidth: 1,
    padding: Spacing.four,
  },
  footerButtons: {
    flexDirection: "row",
    justifyContent: "flex-end",
    gap: Spacing.two,
  },
});
