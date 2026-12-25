import { useMemo } from "react";
import { useRouter, type Href } from "expo-router";
import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useTranslation } from "react-i18next";
import { groupMyRecipeVersions, type MyRecipeVersion } from "@bartendingapp/shared";

import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useMyRecipeVersions } from "./use-recipe-versions";
import { VersionSubmissionStatus } from "./version-submit";

/** AC-10: the recipe screen with the version selected, or the standalone view. */
export function myVersionHref(version: MyRecipeVersion): Href {
  return version.originalVisible && version.recipeId
    ? { pathname: "/recipe/[id]", params: { id: version.recipeId, version: version.id } }
    : { pathname: "/saved/versions/[id]", params: { id: version.id } };
}

/**
 * Spec 0083 AC-10, matching web's my-versions-page-client.tsx: every visible
 * version, grouped under its original's translated name (or the stored name
 * plus "no longer available"), groups by most recent update, versions
 * newest first.
 */
export function MyVersionsScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const router = useRouter();
  const versions = useMyRecipeVersions();
  const groups = useMemo(
    () => (versions.data ? groupMyRecipeVersions(versions.data) : []),
    [versions.data],
  );
  const dateFormat = useMemo(
    () => new Intl.DateTimeFormat(locale, { dateStyle: "medium" }),
    [locale],
  );
  const formatUpdated = (updatedAt: string) => {
    const date = new Date(updatedAt);
    return Number.isNaN(date.getTime()) ? updatedAt : dateFormat.format(date);
  };

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <ScrollView contentContainerStyle={styles.content}>
        <BackButton />
        <Text variant="display" accessibilityRole="header">
          {t("recipeVersion.myVersionsTitle")}
        </Text>

        {versions.isError ? (
          <EmptyState
            title={t("recipeVersion.loadError")}
            action={
              <Button onPress={() => void versions.refetch()}>{t("recipeVersion.retry")}</Button>
            }
          />
        ) : versions.data === undefined ? (
          <View style={styles.centered}>
            <Spinner label={t("recipeVersion.loading")} />
          </View>
        ) : versions.data.length === 0 ? (
          <EmptyState title={t("recipeVersion.noVersions")} />
        ) : (
          groups.map((group) => (
            <View key={group.key} style={styles.group}>
              <Text variant="heading" accessibilityRole="header">
                {group.originalVisible
                  ? group.originalDisplayName
                  : t("recipeVersion.originalUnavailable", { recipe: group.originalDisplayName })}
              </Text>
              {group.versions.map((version) => (
                <Pressable
                  key={version.id}
                  accessibilityRole="link"
                  onPress={() => router.push(myVersionHref(version))}
                  style={(state) => [
                    styles.row,
                    {
                      borderColor: theme.border,
                      backgroundColor: theme.surface,
                      opacity: state.pressed ? 0.85 : 1,
                    },
                  ]}
                >
                  {/* Plain text only (AC-3). */}
                  <Text variant="body">{version.name}</Text>
                  <Text variant="bodySmall" muted>
                    {t("recipeVersion.updatedOn", { date: formatUpdated(version.updatedAt) })}
                  </Text>
                  <VersionSubmissionStatus submission={version.submission} linked={false} />
                </Pressable>
              ))}
            </View>
          ))
        )}
      </ScrollView>
    </SafeAreaView>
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
  group: {
    gap: Spacing.two,
  },
  row: {
    gap: Spacing.half,
    borderWidth: 1,
    borderRadius: Radii.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    minHeight: 44,
  },
});
