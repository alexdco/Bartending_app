import { useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouter, type Href } from "expo-router";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { formatNumber, recipeImageUrl, type CollectionSummary } from "@bartendingapp/shared";

import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { Card } from "@/components/card";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { RecipeImage } from "@/recipes/recipe-image";
import { CollectionNameForm } from "./collection-name-form";
import { useMadeItSummary } from "@/recipe-journal/use-recipe-journal";
import { useMyRecipeVersions } from "@/recipe-versions/use-recipe-versions";
import { useCollections, useCreateCollection, useFavoritesSummary } from "./use-collections";

// Spec 0073 AC-1 and AC-2: Favorites pinned first, then the user's
// collections, most recently updated first, plus New collection. Opened from
// the Account screen's "Saved" button. Spec 0079 AC-7: Made it is pinned
// directly under Favorites and always shows.

export function SavedScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  const collections = useCollections();
  const favorites = useFavoritesSummary();
  const madeIt = useMadeItSummary();
  const versions = useMyRecipeVersions();
  const createCollection = useCreateCollection();
  const [creating, setCreating] = useState(false);

  const error = collections.error ?? favorites.error ?? madeIt.error ?? versions.error;
  const retry = () => {
    void collections.refetch();
    void favorites.refetch();
    void madeIt.refetch();
    void versions.refetch();
  };

  const title = (
    <View style={styles.titleBlock}>
      <BackButton />
      <Text variant="display" accessibilityRole="header">
        {t("saved.title")}
      </Text>
    </View>
  );

  if (error) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={styles.list}>
          {title}
          <EmptyState
            title={t("common.somethingWentWrong")}
            description={t("saved.loadError")}
            action={<Button onPress={retry}>{t("common.retry")}</Button>}
          />
        </View>
      </SafeAreaView>
    );
  }

  if (
    collections.data === undefined ||
    favorites.data === undefined ||
    madeIt.data === undefined ||
    versions.data === undefined
  ) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={styles.list}>
          {title}
          <View style={styles.centered}>
            <Spinner label={t("saved.loading")} />
          </View>
        </View>
      </SafeAreaView>
    );
  }

  const favoritesSummary = favorites.data;
  const madeItSummary = madeIt.data;
  // Spec 0083 AC-10: the original image of the most recently updated version.
  const versionsCover = versions.data[0]?.originalImageUrl ?? null;

  const header = (
    <View style={styles.header}>
      {title}
      {creating ? (
        <Card style={styles.form}>
          <Text variant="heading">{t("saved.newCollection")}</Text>
          <CollectionNameForm
            submitLabel={t("saved.create")}
            failedMessage={t("saved.createFailed")}
            onCancel={() => setCreating(false)}
            onSubmit={async (name) => {
              const result = await createCollection.mutateAsync(name);
              if (result.ok) {
                setCreating(false);
                router.push({ pathname: "/saved/[id]", params: { id: result.value.id } });
              }
              return result;
            }}
          />
        </Card>
      ) : (
        <View style={styles.newRow}>
          <Button onPress={() => setCreating(true)}>{t("saved.newCollection")}</Button>
          {collections.data.length === 0 && (
            <Text variant="body" muted style={styles.firstHint}>
              {t("saved.firstCollection")}
            </Text>
          )}
        </View>
      )}
      <SavedRow
        href="/favorites"
        name={t("saved.favorites")}
        count={favoritesSummary.visibleCount}
        countKey="saved.drinkCount"
        coverImageUrl={favoritesSummary.coverImageUrl}
      />
      <SavedRow
        href="/saved/made-it"
        name={t("saved.madeIt")}
        count={madeItSummary.makeCount}
        countKey="saved.makeCount"
        coverImageUrl={madeItSummary.coverImageUrl}
      />
      {/* Spec 0083 AC-10: pinned directly under Made it, always shown. */}
      <SavedRow
        href="/saved/versions"
        name={t("recipeVersion.myVersionsTitle")}
        count={versions.data.length}
        countKey="recipeVersion.versionCount"
        coverImageUrl={versionsCover}
      />
    </View>
  );

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <FlatList<CollectionSummary>
        data={collections.data}
        keyExtractor={(collection) => collection.id}
        ListHeaderComponent={header}
        keyboardShouldPersistTaps="handled"
        contentContainerStyle={styles.list}
        renderItem={({ item: collection }) => (
          <SavedRow
            href={{ pathname: "/saved/[id]", params: { id: collection.id } }}
            name={collection.name}
            count={collection.visibleCount}
            countKey="saved.drinkCount"
            coverImageUrl={collection.coverImageUrl}
          />
        )}
      />
    </SafeAreaView>
  );
}

interface SavedRowProps {
  href: Href;
  name: string;
  count: number;
  countKey: "saved.drinkCount" | "saved.makeCount" | "recipeVersion.versionCount";
  coverImageUrl: string | null;
}

/** AC-1: one thumbnail (or the placeholder glass), the name, and the visible count. */
function SavedRow({ href, name, count, countKey, coverImageUrl }: SavedRowProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const router = useRouter();
  const countText = t(countKey, { count, value: formatNumber(count, locale, 0) });

  return (
    <Pressable
      accessibilityRole="link"
      accessibilityLabel={`${name}, ${countText}`}
      onPress={() => router.push(href)}
      style={(state) => [
        styles.row,
        {
          borderColor: theme.border,
          backgroundColor: theme.surface,
          opacity: state.pressed ? 0.85 : 1,
        },
      ]}
    >
      <View style={styles.thumb}>
        <RecipeImage uri={recipeImageUrl(coverImageUrl, "card")} style={styles.thumbImage} />
      </View>
      <View style={styles.rowText}>
        <Text variant="body" numberOfLines={1}>
          {name}
        </Text>
        <Text variant="bodySmall" muted>
          {countText}
        </Text>
      </View>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  titleBlock: {
    gap: Spacing.three,
  },
  header: {
    gap: Spacing.three,
  },
  list: {
    padding: Spacing.four,
    gap: Spacing.two,
  },
  form: {
    gap: Spacing.three,
  },
  newRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.three,
  },
  firstHint: {
    flexShrink: 1,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
    borderWidth: 1,
    borderRadius: Radii.medium,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
    minHeight: 44,
  },
  thumb: {
    width: 56,
    height: 56,
    borderRadius: Radii.small,
    overflow: "hidden",
  },
  thumbImage: {
    width: 56,
    height: 56,
  },
  rowText: {
    flex: 1,
    gap: Spacing.half,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.six,
  },
});
