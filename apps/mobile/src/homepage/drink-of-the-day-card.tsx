import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { buildDrinkOfTheDayOpenedEvent, recipeImageUrl } from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { Radii, Spacing } from "@/constants/theme";
import { Card } from "@/components/card";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import { InverseSurface } from "@/hooks/use-theme";
import { alcoholicStatusLabel } from "@/recipes/format";
import { RecipeImage } from "@/recipes/recipe-image";
import { useHomeDrinkOfTheDay } from "./use-homepage-data";

// Spec 0080 AC-1: the daily card directly under the hero. Optional piece, so
// pending, failed, or empty renders nothing (AC-15).
export function DrinkOfTheDayCard({ localDate }: { localDate: string | null }) {
  const router = useRouter();
  const { t } = useTranslation();
  const { data: recipe, isSuccess } = useHomeDrinkOfTheDay(localDate);

  if (!isSuccess || recipe === null) {
    return null;
  }

  const label = t("home.drinkOfTheDay");

  return (
    <Pressable
      onPress={() => {
        const event = buildDrinkOfTheDayOpenedEvent({ recipe_id: recipe.id });
        track(event.name, event.properties);
        router.push({ pathname: "/recipe/[id]", params: { id: recipe.id } });
      }}
      accessibilityRole="button"
      accessibilityLabel={`${label}: ${recipe.name}`}
      style={styles.pressable}
    >
      {/* A featured card is a dark panel: inside it the card fill reads
          inverseControl, which equals surfaceFeature in light and surface in
          dark, so mobile dark is unchanged. */}
      <InverseSurface>
        <Card style={styles.card}>
          <View style={styles.imageWrapper}>
            <RecipeImage uri={recipeImageUrl(recipe.imageUrl, "card")} style={styles.image} />
          </View>
          <View style={styles.text}>
            <Text variant="label" muted>
              {label}
            </Text>
            <Text variant="heading" numberOfLines={2}>
              {recipe.name}
            </Text>
            <Chip>{alcoholicStatusLabel(recipe.alcoholicStatus)}</Chip>
          </View>
        </Card>
      </InverseSurface>
    </Pressable>
  );
}

const IMAGE_SIZE = 112;

const styles = StyleSheet.create({
  pressable: {
    marginHorizontal: Spacing.four,
  },
  card: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.four,
  },
  imageWrapper: {
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
    borderRadius: Radii.small,
    overflow: "hidden",
  },
  image: {
    width: IMAGE_SIZE,
    height: IMAGE_SIZE,
  },
  text: {
    flex: 1,
    minWidth: 0,
    alignItems: "flex-start",
    gap: Spacing.two,
  },
});
