import { useMemo } from "react";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import {
  formatMonthHeading,
  formatNumber,
  groupByMonth,
  recipeImageUrl,
  withRemovedRows,
  type EntryListItem,
  type MadeItHistoryEntry,
  type MonthGroup,
} from "@bartendingapp/shared";
import { BackButton } from "@/components/back-button";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { RecipeImage } from "@/recipes/recipe-image";
import { EntryRow, RemovedRow, useRemovedEntries, type RemovedState } from "./entry-rows";
import { useMadeItEntries, useMadeItSummary } from "./use-recipe-journal";

// Spec 0079 AC-7 to AC-9: every visible make, newest first, under month
// headings that stay continuous across "Load more" pages.

type HistoryItem = EntryListItem<MadeItHistoryEntry> & { readonly madeOn: string };

export function MadeItScreen() {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
  const summary = useMadeItSummary();
  const entries = useMadeItEntries();
  const removedState = useRemovedEntries<MadeItHistoryEntry>();

  const loaded = useMemo(() => entries.data?.pages.flat() ?? [], [entries.data]);
  const months = useMemo(
    () =>
      groupByMonth<HistoryItem>(
        withRemovedRows(loaded, removedState.removed).map((item) => ({
          ...item,
          madeOn: item.entry.madeOn,
        })),
      ),
    [loaded, removedState.removed],
  );

  const title = (
    <View style={styles.titleBlock}>
      <BackButton />
      <Text variant="display" accessibilityRole="header">
        {t("recipeJournal.historyTitle")}
      </Text>
    </View>
  );

  const error = summary.error ?? entries.error;
  if (error || summary.data === undefined || entries.data === undefined) {
    return (
      <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
        <View style={styles.list}>
          {title}
          {error ? (
            <EmptyState
              title={t("recipeJournal.historyLoadError")}
              action={
                <Button
                  onPress={() => {
                    void summary.refetch();
                    void entries.refetch();
                  }}
                >
                  {t("common.retry")}
                </Button>
              }
            />
          ) : (
            <View style={styles.centered}>
              <Spinner label={t("recipeJournal.loading")} />
            </View>
          )}
        </View>
      </SafeAreaView>
    );
  }

  const empty =
    summary.data.makeCount === 0 && loaded.length === 0 && removedState.removed.length === 0;

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <FlatList<MonthGroup<HistoryItem>>
        data={empty ? [] : months}
        keyExtractor={(month) => month.monthKey}
        contentContainerStyle={styles.list}
        ListHeaderComponent={
          <View style={styles.header}>
            {title}
            {empty ? (
              <EmptyState title={t("recipeJournal.historyEmpty")} />
            ) : (
              <Text variant="body">
                {t("recipeJournal.historyTotals", {
                  makes: t("recipeJournal.makes", {
                    count: summary.data.makeCount,
                    value: formatNumber(summary.data.makeCount, locale, 0),
                  }),
                  drinks: t("recipeJournal.differentDrinks", {
                    count: summary.data.drinkCount,
                    value: formatNumber(summary.data.drinkCount, locale, 0),
                  }),
                })}
              </Text>
            )}
          </View>
        }
        renderItem={({ item: month }) => (
          <View style={styles.month}>
            <Text variant="subheading" accessibilityRole="header">
              {formatMonthHeading(month.monthKey, locale)}
            </Text>
            {month.entries.map((item) => (
              <HistoryRow key={item.entry.id} item={item} removedState={removedState} />
            ))}
          </View>
        )}
        ListFooterComponent={
          entries.hasNextPage ? (
            <View style={styles.footer}>
              <Button
                variant="secondary"
                disabled={entries.isFetchingNextPage}
                onPress={() => void entries.fetchNextPage()}
              >
                {entries.isFetchingNextPage
                  ? t("recipeJournal.loadingMore")
                  : t("recipeJournal.loadMore")}
              </Button>
            </View>
          ) : null
        }
      />
    </SafeAreaView>
  );
}

function HistoryRow({
  item,
  removedState,
}: {
  readonly item: HistoryItem;
  readonly removedState: RemovedState<MadeItHistoryEntry>;
}) {
  const router = useRouter();
  const { entry } = item;
  if (item.kind === "removed") {
    return (
      <RemovedRow
        entry={entry}
        error={removedState.errors[entry.id]}
        undoDisabled={removedState.pending.has(entry.id)}
        onUndo={removedState.undo}
        onExpire={removedState.expire}
      />
    );
  }
  return (
    <EntryRow
      entry={entry}
      drinkName={entry.name}
      error={removedState.errors[entry.id]}
      onRemove={removedState.remove}
      lead={
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={entry.name}
          onPress={() => router.push({ pathname: "/recipe/[id]", params: { id: entry.recipeId } })}
          style={(state) => [styles.lead, { opacity: state.pressed ? 0.7 : 1 }]}
        >
          <View style={styles.thumb}>
            <RecipeImage uri={recipeImageUrl(entry.imageUrl, "card")} style={styles.thumb} />
          </View>
          <Text variant="body" numberOfLines={1} style={styles.leadName}>
            {entry.name}
          </Text>
        </Pressable>
      }
    />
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
    gap: Spacing.four,
  },
  month: {
    gap: Spacing.one,
  },
  lead: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
    minHeight: 44,
  },
  leadName: {
    flexShrink: 1,
  },
  thumb: {
    width: 44,
    height: 44,
    borderRadius: Radii.small,
    overflow: "hidden",
  },
  footer: {
    alignItems: "center",
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.six,
  },
});
