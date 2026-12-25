import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import type { RecipeDetail } from "@bartendingapp/shared";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";

export interface FoodPairingsSectionProps {
  recipe: Pick<RecipeDetail, "foodPairings">;
}

/**
 * Pairs well with (spec 0085): the recipe's 2 or 3 foods in rank order, as
 * plain, non tappable text in a list (AC-1, AC-4). Renders nothing at all
 * when the recipe has no pairings. It reads the catalog recipe, never the
 * version context, so the My version tab shows the original's (AC-3).
 */
export function FoodPairingsSection({ recipe }: FoodPairingsSectionProps) {
  const { t } = useTranslation();
  if (recipe.foodPairings.length === 0) return null;

  return (
    <View style={styles.section}>
      <Text variant="heading" accessibilityRole="header">
        {t("recipe.foodPairings.heading")}
      </Text>
      <View accessibilityRole="list" style={styles.list}>
        {recipe.foodPairings.map((pairing, index) => (
          <Text key={pairing.id} variant="body">
            {index > 0 ? "·  " : ""}
            {pairing.name}
          </Text>
        ))}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
  list: {
    flexDirection: "row",
    flexWrap: "wrap",
    columnGap: Spacing.two,
  },
});
