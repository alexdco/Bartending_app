import { useCallback, useEffect, useState, type ReactNode } from "react";
import { AccessibilityInfo, FlatList, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useFocusEffect, useRouter } from "expo-router";
import { useTranslation } from "react-i18next";
import { formatNumber, localToday } from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Colors, Radii, Spacing, panelBackground } from "@/constants/theme";
import { InverseSurface, useTheme, useThemeName } from "@/hooks/use-theme";
import { useIngredientSearch } from "@/pantry/use-ingredient-search";
import { usePantry } from "@/pantry/use-pantry";
import { useAddPantryItem, useRemovePantryItem } from "@/pantry/use-pantry-mutations";
import { UnlockIngredientsSection } from "@/pantry/unlock-ingredients-section";
import { MyGearSection } from "@/pantry/my-gear-section";
import { HomemadeSyrupTracker } from "@/pantry/homemade-syrup-tracker";
import { SyrupWarningBanner } from "@/pantry/syrup-warning-banner";
import { useSyrupWarningShown } from "@/pantry/use-syrup-warning-shown";
import { useActiveLocale } from "@/i18n";

const DEBOUNCE_MS = 300;

/**
 * The moss green empty state panel in light (Emerald Speakeasy). Mobile dark
 * had no panel here, so it renders the empty state as before.
 */
function PantryEmptyPanel({ children }: { children: ReactNode }) {
  const themeName = useThemeName();
  const background = panelBackground(themeName, "empty");
  if (background === null) {
    return <>{children}</>;
  }
  return (
    <View style={[styles.emptyPanel, { backgroundColor: background }]}>
      <InverseSurface>{children}</InverseSurface>
    </View>
  );
}

export default function PantryScreen() {
  const theme = useTheme();
  // Light: the pale sage link on the moss panel. Dark: the link as it was.
  const starterKitLinkColor =
    useThemeName() === "light" ? Colors.light.inverseAccent : theme.accent;
  const [inputValue, setInputValue] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");
  // Spec 0070 AC-7: lives outside the section so it survives the last row leaving.
  const [unlockedCount, setUnlockedCount] = useState<number | null>(null);
  const { t } = useTranslation();
  const locale = useActiveLocale();
  const router = useRouter();

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(inputValue.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [inputValue]);

  const pantry = usePantry();
  const ingredientSearch = useIngredientSearch(debouncedQuery);
  const addPantryItem = useAddPantryItem();
  const removePantryItem = useRemovePantryItem();

  // Spec 0082: the device's local day, recomputed every render and on screen
  // focus, so a screen left open past midnight updates when it comes back.
  const [, setFocusTick] = useState(0);
  useFocusEffect(useCallback(() => setFocusTick((tick) => tick + 1), []));
  const today = localToday(new Date());
  useSyrupWarningShown(pantry.data, today);

  const hasPantryItems = (pantry.data ?? []).length > 0;
  const unlockedLine = (count: number) =>
    t("pantry.unlockedDrinks", { count, value: formatNumber(count, locale, 0) });

  const handleUnlocked = (count: number) => {
    setUnlockedCount(count);
    // iOS ignores live regions, so announce directly too.
    AccessibilityInfo.announceForAccessibility(unlockedLine(count));
  };

  const pantryIds = new Set((pantry.data ?? []).map((item) => item.ingredientId));

  return (
    // The header badge bar and the tab bar already clear the system bars.
    <SafeAreaView
      edges={["left", "right"]}
      style={[styles.container, { backgroundColor: theme.bg }]}
    >
      <View style={styles.header}>
        <Text variant="display">Your pantry</Text>
        {/* Spec 0074 AC-1: waits for the pantry so the review can mark owned bottles. */}
        <Button
          variant="secondary"
          onPress={() => router.push("/pantry-scan")}
          disabled={!pantry.isSuccess}
          accessibilityLabel={t("pantry.scan.buttonLabel")}
          style={styles.scanButton}
        >
          {t("pantry.scan.button")}
        </Button>
        {/* Spec 0077 AC-1. */}
        <Pressable
          accessibilityRole="link"
          hitSlop={8}
          onPress={() => router.push("/starter-kit")}
          style={styles.starterKitLink}
        >
          <Text variant="bodySmall" style={{ color: theme.accent }}>
            {t("pantry.starterKitLink")}
          </Text>
        </Pressable>
        {/* Spec 0082 AC-5: built from the same fetched list as the rows (AC-15). */}
        {pantry.data && <SyrupWarningBanner items={pantry.data} today={today} />}
        <Input
          label="Add an ingredient"
          placeholder="Lime, gin, simple syrup..."
          value={inputValue}
          onChangeText={setInputValue}
        />
        {debouncedQuery !== "" && (
          <View
            style={[
              styles.searchResults,
              { borderColor: theme.border, backgroundColor: theme.surface },
            ]}
          >
            {ingredientSearch.isPending ? (
              <View style={styles.centered}>
                <Spinner label="Searching ingredients" />
              </View>
            ) : (ingredientSearch.data ?? []).length === 0 ? (
              <Text variant="bodySmall" muted>
                No matching ingredients.
              </Text>
            ) : (
              (ingredientSearch.data ?? []).map((ingredient) => {
                const alreadyAdded = pantryIds.has(ingredient.id);
                return (
                  <View key={ingredient.id} style={styles.row}>
                    <Text variant="body">{ingredient.name}</Text>
                    <Button
                      variant="secondary"
                      disabled={alreadyAdded}
                      onPress={() =>
                        addPantryItem.mutate(
                          { ingredientId: ingredient.id, name: ingredient.name },
                          { onSuccess: () => setInputValue("") },
                        )
                      }
                    >
                      {alreadyAdded ? "Added" : "Add"}
                    </Button>
                  </View>
                );
              })
            )}
          </View>
        )}
        {addPantryItem.isError && (
          <Text variant="bodySmall" style={{ color: theme.danger }}>
            Couldn&apos;t add that ingredient. Check your connection and try again.
          </Text>
        )}
        {removePantryItem.isError && (
          <Text variant="bodySmall" style={{ color: theme.danger }}>
            Couldn&apos;t remove that ingredient. Check your connection and try again.
          </Text>
        )}
      </View>

      {pantry.error ? (
        <EmptyState
          title="Something went wrong"
          description="We couldn't load your pantry. Check your connection and try again."
          action={<Button onPress={() => pantry.refetch()}>Retry</Button>}
        />
      ) : pantry.isPending ? (
        <View style={styles.centered}>
          <Spinner label="Loading pantry" />
        </View>
      ) : (
        <FlatList
          data={pantry.data ?? []}
          keyExtractor={(item) => item.ingredientId}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View
              style={[
                styles.pantryRow,
                { borderColor: theme.border, backgroundColor: theme.surface },
              ]}
            >
              <View style={styles.pantryRowText}>
                <Text variant="body">{item.name}</Text>
                {/* Spec 0082 AC-1: rows with no syrup kind look as they always have. */}
                {item.syrup && (
                  <HomemadeSyrupTracker
                    ingredientId={item.ingredientId}
                    name={item.name}
                    syrup={item.syrup}
                    today={today}
                  />
                )}
              </View>
              <Button
                variant="secondary"
                onPress={() => removePantryItem.mutate({ ingredientId: item.ingredientId })}
              >
                Remove
              </Button>
            </View>
          )}
          ListFooterComponent={
            <View>
              {unlockedCount !== null && (
                <Text variant="bodySmall" accessibilityLiveRegion="polite" style={styles.status}>
                  {unlockedLine(unlockedCount)}
                </Text>
              )}
              <UnlockIngredientsSection
                hasPantryItems={hasPantryItems}
                onUnlocked={handleUnlocked}
                onAction={() => setUnlockedCount(null)}
              />
              {/* Spec 0075 AC-4: My gear, below the bottles. */}
              <MyGearSection />
            </View>
          }
          ListEmptyComponent={
            <PantryEmptyPanel>
              <EmptyState
                title="Your pantry is empty"
                description="Search for an ingredient above to add it to your pantry."
                action={
                  <Pressable
                    accessibilityRole="link"
                    hitSlop={8}
                    onPress={() => router.push("/starter-kit")}
                  >
                    <Text variant="body" style={{ color: starterKitLinkColor }}>
                      {t("pantry.emptyStarterKit")}
                    </Text>
                  </Pressable>
                }
              />
            </PantryEmptyPanel>
          }
        />
      )}
    </SafeAreaView>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  emptyPanel: {
    marginHorizontal: Spacing.four,
    paddingHorizontal: Spacing.four,
    borderRadius: Radii.large,
  },
  header: {
    gap: Spacing.three,
    padding: Spacing.four,
  },
  searchResults: {
    gap: Spacing.one,
    borderWidth: 1,
    borderRadius: Spacing.two,
    padding: Spacing.two,
  },
  row: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingHorizontal: Spacing.two,
    paddingVertical: Spacing.one,
  },
  list: {
    paddingHorizontal: Spacing.four,
    paddingBottom: Spacing.four,
    gap: Spacing.two,
  },
  pantryRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  pantryRowText: {
    flexShrink: 1,
    gap: Spacing.half,
    paddingRight: Spacing.two,
  },
  status: {
    paddingTop: Spacing.four,
  },
  starterKitLink: {
    alignSelf: "flex-start",
  },
  scanButton: {
    alignSelf: "flex-start",
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.six,
  },
});
