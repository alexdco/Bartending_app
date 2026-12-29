import { Pressable, ScrollView, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { HOMEPAGE_CAROUSEL_LIMIT, recipeImageUrl } from "@bartendingapp/shared";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { openDrinkIdea } from "@/drink-ideas/drink-idea-opened";
import { useDrinkIdeas } from "@/drink-ideas/use-drink-ideas";
import { useTheme } from "@/hooks/use-theme";
import { goToTab } from "@/navigation/go-to-tab";
import { ArchImage } from "@/recipes/arch-image";
import { useOpenRecipe } from "@/recipes/use-open-recipe";

/**
 * Drinks the pantry covers in full (spec 0108 AC-1). An extra, not the way in:
 * it shows nothing while loading, on failure, or with no match, and the Drink
 * ideas row below is always there.
 */
export function MakeNowStrip({ enabled }: { readonly enabled: boolean }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const openRecipe = useOpenRecipe();
  const { data } = useDrinkIdeas({ enabled });
  const drinks = (data?.pages[0] ?? [])
    .filter((match) => match.missingRatio === 0)
    .slice(0, HOMEPAGE_CAROUSEL_LIMIT);

  if (!enabled || drinks.length === 0) return null;

  return (
    <View style={styles.section}>
      <View style={styles.header}>
        <Text variant="heading" accessibilityRole="header" style={styles.title}>
          {t("home.canMakeNow")}
        </Text>
        <Pressable
          accessibilityRole="link"
          accessibilityLabel={`${t("myBar.seeAll")}, ${t("nav.drinkIdeas")}`}
          hitSlop={8}
          onPress={() => goToTab({ pathname: "/my-bar", params: { section: "ideas" } })}
          style={styles.seeAll}
        >
          <Text variant="label" style={{ color: theme.accentSoft }}>
            {t("myBar.seeAll")}
          </Text>
        </Pressable>
      </View>
      <ScrollView
        horizontal
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.drinks}
      >
        {drinks.map((drink) => (
          <Pressable
            key={drink.id}
            accessibilityRole="button"
            accessibilityLabel={drink.name}
            onPress={() => {
              openDrinkIdea(drink.id, drink.version);
              openRecipe(drink.id, { mocktailVersion: drink.version === "mocktail" });
            }}
            style={(state) => [styles.drink, { opacity: state.pressed ? 0.85 : 1 }]}
          >
            <ArchImage uri={recipeImageUrl(drink.imageUrl, "card")} style={styles.photo} />
            <Text variant="subheading" numberOfLines={2}>
              {drink.name}
            </Text>
          </Pressable>
        ))}
      </ScrollView>
    </View>
  );
}

const PHOTO_WIDTH = 112;

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
  },
  title: {
    flexShrink: 1,
  },
  seeAll: {
    minHeight: 44,
    justifyContent: "center",
  },
  drinks: {
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
  },
  drink: {
    width: PHOTO_WIDTH,
    gap: Spacing.two,
  },
  photo: {
    width: PHOTO_WIDTH,
    height: 124,
  },
});
