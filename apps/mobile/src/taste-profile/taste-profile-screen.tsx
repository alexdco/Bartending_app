import { useState } from "react";
import { Alert, Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import {
  NEUTRAL_TASTE_VALUES,
  visibleTasteAxes,
  withTaste,
  type TasteValues,
} from "@bartendingapp/shared";

import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useMocktailsQuery } from "@/mocktails/mocktails-context";
import { useSearchSort } from "@/recipes/search-sort-context";
import { goToTab } from "@/navigation/go-to-tab";
import { TasteScale } from "./taste-scale";
import {
  useResetTasteProfile,
  useSaveFirstTasteProfile,
  useTasteEditor,
  useTasteProfileState,
} from "./use-taste-profile";

/**
 * Spec 0081 AC-3 to AC-5, AC-8: the taste profile screen. A skeleton while
 * the profile loads, an error with Retry if that fails (never the first take
 * quiz, whose Save could overwrite a real profile), the first take quiz with
 * "Save my tastes" when there is no profile, and the autosave editor with
 * Reset when there is one.
 */
export function TasteProfileScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const profile = useTasteProfileState();
  const [justSaved, setJustSaved] = useState(false);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton />
        <Text variant="display" accessibilityRole="header">
          {t("tasteProfile.title")}
        </Text>
        <Text variant="body" muted>
          {t("tasteProfile.intro")}
        </Text>

        {profile.status === "pending" ? (
          <TasteProfileSkeleton label={t("tasteProfile.loading")} />
        ) : profile.status === "error" ? (
          <EmptyState
            title={t("tasteProfile.loadErrorTitle")}
            description={t("tasteProfile.loadErrorDescription")}
            action={<Button onPress={profile.retry}>{t("tasteProfile.retry")}</Button>}
          />
        ) : profile.status === "none" || profile.profile === null ? (
          <FirstTakeQuiz onSaved={() => setJustSaved(true)} />
        ) : (
          <>
            {justSaved && <SavedConfirmation />}
            <TasteEditor values={profile.profile.values} onReset={() => setJustSaved(false)} />
          </>
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function TasteProfileSkeleton({ label }: { label: string }) {
  const theme = useTheme();
  return (
    <View accessible accessibilityRole="progressbar" accessibilityLabel={label} style={styles.gap}>
      {[0, 1, 2, 3].map((row) => (
        <View key={row} style={styles.skeletonRow}>
          <View style={[styles.skeletonName, { backgroundColor: theme.surfaceSelected }]} />
          <View style={[styles.skeletonScale, { backgroundColor: theme.surfaceSelected }]} />
        </View>
      ))}
    </View>
  );
}

function TasteScales({
  values,
  onChange,
}: {
  values: TasteValues;
  onChange: (values: TasteValues) => void;
}) {
  // AC-9: Strong is hidden in mocktails only mode; its saved value is kept.
  const { mocktailsOnly } = useMocktailsQuery();
  return (
    <View style={styles.scales}>
      {visibleTasteAxes(mocktailsOnly).map((axis) => (
        <TasteScale
          key={axis}
          axis={axis}
          value={values[axis]}
          onValueChange={(value) => onChange(withTaste(values, axis, value))}
        />
      ))}
    </View>
  );
}

/** AC-3: nothing is saved until "Save my tastes"; leaving saves nothing. */
function FirstTakeQuiz({ onSaved }: { onSaved: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const [values, setValues] = useState<TasteValues>(NEUTRAL_TASTE_VALUES);
  const save = useSaveFirstTasteProfile();

  return (
    <View style={styles.scales}>
      <TasteScales values={values} onChange={setValues} />
      {save.isError && (
        <Text
          variant="bodySmall"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{ color: theme.danger }}
        >
          {t("tasteProfile.saveError")}
        </Text>
      )}
      <Button
        style={styles.selfStart}
        disabled={save.isPending}
        onPress={() => save.mutate(values, { onSuccess: onSaved })}
      >
        {save.isPending ? t("tasteProfile.saving") : t("tasteProfile.saveFirst")}
      </Button>
    </View>
  );
}

/** AC-3: shown once after the first save, with where to see it at work. */
function SavedConfirmation() {
  const { t } = useTranslation();
  const theme = useTheme();
  const [, pickSort] = useSearchSort();

  return (
    <Card accessibilityLiveRegion="polite" style={styles.gapSmall}>
      <Text variant="label">{t("tasteProfile.savedTitle")}</Text>
      <View style={styles.links}>
        <Pressable
          accessibilityRole="link"
          hitSlop={8}
          onPress={() => {
            pickSort("for_you");
            goToTab("/search");
          }}
        >
          <Text variant="label" style={[styles.link, { color: theme.accent }]}>
            {t("tasteProfile.savedSearchLink")}
          </Text>
        </Pressable>
        <Pressable accessibilityRole="link" hitSlop={8} onPress={() => goToTab("/")}>
          <Text variant="label" style={[styles.link, { color: theme.accent }]}>
            {t("tasteProfile.savedHomeLink")}
          </Text>
        </Pressable>
      </View>
    </Card>
  );
}

/** AC-4, AC-5: autosave (no Save button), inline error with Retry, Reset. */
function TasteEditor({ values, onReset }: { values: TasteValues; onReset: () => void }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const editor = useTasteEditor();
  const reset = useResetTasteProfile();

  const confirmReset = () => {
    Alert.alert(t("tasteProfile.reset"), t("tasteProfile.resetConfirm"), [
      { text: t("common.cancel"), style: "cancel" },
      {
        text: t("tasteProfile.reset"),
        style: "destructive",
        onPress: () => reset.mutate(undefined, { onSuccess: onReset }),
      },
    ]);
  };

  return (
    <View style={styles.scales}>
      <Text variant="bodySmall" muted>
        {t("tasteProfile.autosaveNote")}
      </Text>
      <TasteScales values={values} onChange={editor.change} />
      {editor.failed && (
        <View accessibilityRole="alert" accessibilityLiveRegion="polite" style={styles.errorRow}>
          <Text variant="bodySmall" style={[styles.errorText, { color: theme.danger }]}>
            {t("tasteProfile.autosaveError")}
          </Text>
          <Button variant="secondary" onPress={editor.retry}>
            {t("tasteProfile.retry")}
          </Button>
        </View>
      )}
      {reset.isError && (
        <Text
          variant="bodySmall"
          accessibilityRole="alert"
          accessibilityLiveRegion="polite"
          style={{ color: theme.danger }}
        >
          {t("tasteProfile.resetError")}
        </Text>
      )}
      <Button
        variant="secondary"
        style={styles.selfStart}
        disabled={reset.isPending}
        onPress={confirmReset}
      >
        {t("tasteProfile.reset")}
      </Button>
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    gap: Spacing.four,
    padding: Spacing.four,
    paddingBottom: Spacing.six,
  },
  gap: {
    gap: Spacing.four,
  },
  gapSmall: {
    gap: Spacing.two,
  },
  scales: {
    gap: Spacing.five,
  },
  skeletonRow: {
    gap: Spacing.two,
  },
  skeletonName: {
    height: 20,
    width: 96,
    borderRadius: Radii.small,
  },
  skeletonScale: {
    height: 48,
    borderRadius: Radii.medium,
  },
  selfStart: {
    alignSelf: "flex-start",
  },
  links: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.four,
  },
  link: {
    textDecorationLine: "underline",
  },
  errorRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.three,
  },
  errorText: {
    flexShrink: 1,
  },
});
