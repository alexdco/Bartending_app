import { useMemo, useState } from "react";
import { useRouter } from "expo-router";
import { ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import {
  versionLineToDetail,
  type BatchUnit,
  type ConvertibleUnit,
  type RecipeVersionDetail,
  type VersionLineMark,
} from "@bartendingapp/shared";

import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { BatchPanel } from "@/recipes/batch-panel";
import { IngredientList } from "@/recipes/ingredient-list";
import { RecipeImage } from "@/recipes/recipe-image";
import { StrengthLine } from "@/recipes/strength-line";
import { useAcknowledgeRecipeVersionOriginal, useRecipeVersion } from "./use-recipe-versions";
import { useConfirmDeleteVersion } from "./version-header";
import { VersionSubmissionStatus, VersionSubmitAction } from "./version-submit";

const NO_PICK = () => undefined;

/**
 * Spec 0083 AC-9, matching web's standalone-version-page-client.tsx: a
 * version on its own, for an original that is gone or hidden in the current
 * mode (AC-13). Name, lines, instructions, units, strength, batch, Edit,
 * Delete, and Submit, under the placeholder glass.
 */
export function StandaloneVersionScreen({ id }: { id: string }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const version = useRecipeVersion(id);

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton />
        {version.isError ? (
          <EmptyState
            title={t("recipeVersion.loadError")}
            action={
              <Button onPress={() => void version.refetch()}>{t("recipeVersion.retry")}</Button>
            }
          />
        ) : version.isPending ? (
          <View style={styles.centered}>
            <Spinner label={t("recipeVersion.loading")} />
          </View>
        ) : version.data ? (
          <VersionView version={version.data} />
        ) : (
          <EmptyState
            title={t("recipeVersion.versionUnavailable")}
            action={
              <Button onPress={() => router.replace("/saved/versions")}>
                {t("recipeVersion.myVersionsTitle")}
              </Button>
            }
          />
        )}
      </ScrollView>
    </SafeAreaView>
  );
}

function VersionView({ version }: { version: RecipeVersionDetail }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const acknowledge = useAcknowledgeRecipeVersionOriginal();
  const remove = useConfirmDeleteVersion(() => router.replace("/saved/versions"));
  const [toggleUnit, setToggleUnit] = useState<ConvertibleUnit>("oz");
  const [pickedBatchUnit, setPickedBatchUnit] = useState<BatchUnit | null>(null);
  const lines = useMemo(() => version.lines.map(versionLineToDetail), [version.lines]);
  // No marks here (there is no original to compare with); a mark list still
  // tells the list these are version lines, so no pantry or shopping buttons.
  const marks = useMemo<readonly VersionLineMark[]>(() => lines.map(() => "same"), [lines]);

  const originalName = version.originalDisplayName ?? version.originalName;
  const recipeId = version.originalVisible ? version.recipeId : null;

  return (
    <>
      <View style={styles.titleRow}>
        <RecipeImage uri={null} style={styles.thumb} />
        <View style={styles.titleText}>
          {/* Plain text only (AC-3). */}
          <Text variant="display" accessibilityRole="header">
            {version.name}
          </Text>
          {recipeId ? (
            <Text
              variant="body"
              muted
              accessibilityRole="link"
              style={styles.link}
              onPress={() =>
                router.push({
                  pathname: "/recipe/[id]",
                  params: { id: recipeId, version: version.id },
                })
              }
            >
              {t("recipeVersion.basedOn", { recipe: originalName })}
            </Text>
          ) : (
            <Text variant="body" muted>
              {t("recipeVersion.basedOnUnavailable", { recipe: version.originalName })}
            </Text>
          )}
        </View>
      </View>

      <View style={styles.actions}>
        <Button
          variant="secondary"
          onPress={() =>
            router.push({ pathname: "/saved/versions/[id]/edit", params: { id: version.id } })
          }
        >
          {t("recipeVersion.edit")}
        </Button>
        <Button
          variant="secondary"
          onPress={() => remove.confirmDelete(version, version.recipeId)}
          disabled={remove.pending}
        >
          {t("recipeVersion.delete")}
        </Button>
        <VersionSubmitAction
          versionId={version.id}
          recipeId={version.recipeId}
          submission={version.submission}
        />
      </View>
      <VersionSubmissionStatus submission={version.submission} />
      {remove.failed && (
        <Text variant="bodySmall" style={{ color: theme.danger }} accessibilityRole="alert">
          {t("recipeVersion.deleteFailed")}
        </Text>
      )}

      {/* AC-8: shown only while the original is readable. */}
      {version.originalChanged && (
        <View
          style={[styles.notice, { backgroundColor: theme.surfaceSelected }]}
          accessibilityLiveRegion="polite"
        >
          <Text variant="bodySmall">{t("recipeVersion.originalChanged")}</Text>
          <View style={styles.actions}>
            {recipeId && (
              <Button
                variant="secondary"
                onPress={() => router.push({ pathname: "/recipe/[id]", params: { id: recipeId } })}
              >
                {t("recipeVersion.viewOriginal")}
              </Button>
            )}
            <Button
              variant="secondary"
              onPress={() => acknowledge.mutate(version.id)}
              disabled={acknowledge.isPending}
            >
              {t("recipeVersion.dismiss")}
            </Button>
          </View>
        </View>
      )}

      <StrengthLine
        recipe={{
          id: version.recipeId ?? version.id,
          ingredients: lines,
          method: null,
          credit: null,
        }}
      />

      <View style={styles.section}>
        <Text variant="heading" accessibilityRole="header">
          Ingredients
        </Text>
        <IngredientList
          ingredients={lines}
          mocktail={null}
          onPick={NO_PICK}
          unit={toggleUnit}
          onUnitChange={setToggleUnit}
          versionMarks={marks}
          alcoholFree={false}
          homeSwaps={false}
        />
      </View>

      <View style={styles.section}>
        <Text variant="heading" accessibilityRole="header">
          {t("recipe.instructions")}
        </Text>
        <Text variant="body">{version.instructions}</Text>
      </View>

      <BatchPanel
        recipeId={version.recipeId ?? version.id}
        method={null}
        ingredients={lines}
        unit={pickedBatchUnit ?? toggleUnit}
        onUnitChange={setPickedBatchUnit}
      />
    </>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  content: {
    gap: Spacing.four,
    padding: Spacing.four,
  },
  centered: {
    alignItems: "center",
    paddingVertical: Spacing.six,
  },
  titleRow: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
  },
  thumb: {
    width: 80,
    height: 80,
    borderRadius: Radii.medium,
  },
  titleText: {
    flexShrink: 1,
    gap: Spacing.one,
  },
  link: {
    textDecorationLine: "underline",
  },
  actions: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: Spacing.two,
  },
  notice: {
    gap: Spacing.two,
    borderRadius: Radii.medium,
    padding: Spacing.three,
  },
  section: {
    gap: Spacing.two,
  },
});
