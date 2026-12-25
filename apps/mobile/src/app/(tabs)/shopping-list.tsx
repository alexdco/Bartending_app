import { useEffect, useState } from "react";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";
import { FlatList, Pressable, StyleSheet, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { quantityParts } from "@bartendingapp/shared";

import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { useQuantityText } from "@/party/use-quantity-text";
import { useIngredientSearch } from "@/pantry/use-ingredient-search";
import { usePantry } from "@/pantry/use-pantry";
import { useShoppingList } from "@/shopping-list/use-shopping-list";
import {
  useAddShoppingListItem,
  useBuyShoppingListItem,
  useRemoveShoppingListItem,
} from "@/shopping-list/use-shopping-list-mutations";

const DEBOUNCE_MS = 300;

export default function ShoppingListScreen() {
  const theme = useTheme();
  const { t } = useTranslation();
  const router = useRouter();
  const locale = useActiveLocale();
  const quantity = useQuantityText();
  const [inputValue, setInputValue] = useState("");
  const [debouncedQuery, setDebouncedQuery] = useState("");

  useEffect(() => {
    const timeout = setTimeout(() => setDebouncedQuery(inputValue.trim()), DEBOUNCE_MS);
    return () => clearTimeout(timeout);
  }, [inputValue]);

  const shoppingList = useShoppingList();
  const ingredientSearch = useIngredientSearch(debouncedQuery);
  const addShoppingListItem = useAddShoppingListItem();
  const removeShoppingListItem = useRemoveShoppingListItem();
  const buyShoppingListItem = useBuyShoppingListItem();

  const shoppingListIds = new Set((shoppingList.data ?? []).map((item) => item.ingredientId));

  // AC-8: pantry items stay addable here; the marker is information only.
  const pantry = usePantry();
  const pantryIds = new Set((pantry.data ?? []).map((item) => item.ingredientId));

  return (
    // The header badge bar and the tab bar already clear the system bars.
    <SafeAreaView
      edges={["left", "right"]}
      style={[styles.container, { backgroundColor: theme.bg }]}
    >
      <View style={styles.header}>
        <View style={styles.titleRow}>
          <Text variant="display">Shopping list</Text>
          {/* Spec 0072 AC-1: the mobile entry to party plans. */}
          <Button variant="secondary" onPress={() => router.push("/party")}>
            {t("party.title")}
          </Button>
        </View>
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
                const alreadyAdded = shoppingListIds.has(ingredient.id);
                return (
                  <View key={ingredient.id} style={styles.row}>
                    <View>
                      <Text variant="body">{ingredient.name}</Text>
                      {pantryIds.has(ingredient.id) && (
                        <Text variant="bodySmall" muted>
                          In your pantry
                        </Text>
                      )}
                    </View>
                    <Button
                      variant="secondary"
                      disabled={alreadyAdded}
                      onPress={() =>
                        addShoppingListItem.mutate(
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
        {addShoppingListItem.isError && (
          <Text variant="bodySmall" style={{ color: theme.danger }}>
            Couldn&apos;t add that ingredient. Check your connection and try again.
          </Text>
        )}
        {removeShoppingListItem.isError && (
          <Text variant="bodySmall" style={{ color: theme.danger }}>
            Couldn&apos;t remove that ingredient. Check your connection and try again.
          </Text>
        )}
        {buyShoppingListItem.isError && (
          <Text variant="bodySmall" style={{ color: theme.danger }}>
            Couldn&apos;t mark that ingredient as bought. Check your connection and try again.
          </Text>
        )}
      </View>

      {shoppingList.error ? (
        <EmptyState
          title="Something went wrong"
          description="We couldn't load your shopping list. Check your connection and try again."
          action={<Button onPress={() => shoppingList.refetch()}>Retry</Button>}
        />
      ) : shoppingList.isPending ? (
        <View style={styles.centered}>
          <Spinner label="Loading shopping list" />
        </View>
      ) : (
        <FlatList
          data={shoppingList.data ?? []}
          keyExtractor={(item) => item.ingredientId}
          contentContainerStyle={styles.list}
          renderItem={({ item }) => (
            <View
              style={[
                styles.shoppingListRow,
                { borderColor: theme.border, backgroundColor: theme.surface },
              ]}
            >
              {/* Spec 0072 AC-11: a sent row shows its quantity and plan; a row
                  with no quantity looks exactly as before. */}
              <View style={styles.itemText}>
                <Text variant="body">{item.name}</Text>
                {quantityParts(item, locale).length > 0 && (
                  <Text variant="bodySmall" muted>
                    {quantity.parts(quantityParts(item, locale)).join(" · ")}
                  </Text>
                )}
                {item.partyPlanId !== null && item.partyPlanName !== null && (
                  <Pressable
                    accessibilityRole="link"
                    onPress={() =>
                      router.push({
                        pathname: "/party/[id]",
                        params: { id: item.partyPlanId ?? "" },
                      })
                    }
                  >
                    <Text variant="bodySmall" style={[styles.link, { color: theme.accent }]}>
                      {t("party.forPlan", { name: item.partyPlanName })}
                    </Text>
                  </Pressable>
                )}
              </View>
              <View style={styles.actions}>
                <Button
                  variant="primary"
                  onPress={() => buyShoppingListItem.mutate({ ingredientId: item.ingredientId })}
                >
                  Bought
                </Button>
                <Button
                  variant="secondary"
                  onPress={() => removeShoppingListItem.mutate({ ingredientId: item.ingredientId })}
                >
                  Remove
                </Button>
              </View>
            </View>
          )}
          ListEmptyComponent={
            <EmptyState
              title="Your shopping list is empty"
              description="Search for an ingredient above to add it to your shopping list."
            />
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
  shoppingListRow: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    borderWidth: 1,
    borderRadius: Spacing.two,
    paddingHorizontal: Spacing.three,
    paddingVertical: Spacing.two,
  },
  titleRow: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
  },
  itemText: {
    flex: 1,
    gap: 2,
  },
  link: {
    textDecorationLine: "underline",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  centered: {
    alignItems: "center",
    justifyContent: "center",
    paddingVertical: Spacing.six,
  },
});
