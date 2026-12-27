import { Image } from "expo-image";
import { useRouter } from "expo-router";
import { Pressable, StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import {
  buildDrinkOfTheDayOpenedEvent,
  recipeImageUrl,
  type RecipeSearchResult,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { PanelHeader } from "@/components/panel-header";
import { Text } from "@/components/text";
import { Radii, Spacing, TypeScale } from "@/constants/theme";
import { FavoriteToggle } from "@/favorites/favorite-toggle";
import { useFavoriteRecipeIds } from "@/favorites/use-favorites";
import { useToggleFavorite } from "@/favorites/use-favorite-mutations";
import { useTheme } from "@/hooks/use-theme";
import { goToTab } from "@/navigation/go-to-tab";
import { ArchImage } from "@/recipes/arch-image";
import { alcoholicStatusLabel } from "@/recipes/format";
import { heroNameSize } from "./hero-name-size";
import { useHomeDrinkOfTheDay } from "./use-homepage-data";

function Brand() {
  const theme = useTheme();
  return (
    <View style={styles.brand}>
      <Image
        source={require("@/assets/images/brand-mark.png")}
        tintColor={theme.accentSoft}
        contentFit="contain"
        accessible={false}
        style={styles.mark}
      />
      <Text variant="subheading">Cocktailist</Text>
    </View>
  );
}

function DailyDrink({ recipe }: { readonly recipe: RecipeSearchResult }) {
  const theme = useTheme();
  const router = useRouter();
  const { t } = useTranslation();
  const { data: favoriteIds } = useFavoriteRecipeIds();
  const { toggle, isPending } = useToggleFavorite();
  const isFavorited = favoriteIds?.includes(recipe.id) ?? false;
  const label = t("home.drinkOfTheDay");
  const nameSize = heroNameSize(recipe.name);

  const trackOpened = () => {
    const event = buildDrinkOfTheDayOpenedEvent({ recipe_id: recipe.id });
    track(event.name, event.properties);
  };

  return (
    <View style={styles.daily}>
      <Pressable
        accessibilityRole="button"
        accessibilityLabel={`${label}: ${recipe.name}, ${alcoholicStatusLabel(recipe.alcoholicStatus)}`}
        onPress={() => {
          trackOpened();
          router.push({ pathname: "/recipe/[id]", params: { id: recipe.id } });
        }}
        style={(state) => [styles.link, { opacity: state.pressed ? 0.85 : 1 }]}
      >
        <View style={[styles.outline, { borderColor: theme.border }]}>
          <ArchImage uri={recipeImageUrl(recipe.imageUrl, "card")} style={styles.photo} />
        </View>
        <Text variant="bodySmall" muted style={styles.label}>
          {label}
        </Text>
        <Text
          variant="hero"
          numberOfLines={3}
          maxFontSizeMultiplier={1.2}
          style={[
            styles.name,
            { fontSize: nameSize, lineHeight: nameSize * TypeScale.hero.lineHeight * 1.05 },
          ]}
        >
          {recipe.name}
        </Text>
      </Pressable>
      <View style={styles.actions}>
        <Button
          variant="inverse"
          onPress={() => {
            trackOpened();
            router.push({ pathname: "/recipe/[id]/make", params: { id: recipe.id } });
          }}
        >
          {t("guidedMode.makeIt")}
        </Button>
        <View style={[styles.heart, { borderColor: theme.border }]}>
          <FavoriteToggle
            plain
            recipeName={recipe.name}
            isFavorited={isFavorited}
            disabled={isPending}
            onToggle={() => toggle(recipe.id, isFavorited)}
          />
        </View>
      </View>
    </View>
  );
}

// Spec 0106 AC-6: the daily drink (spec 0080 AC-1) opens Home. The panel
// always shows; with no drink (failed or none) it offers search instead, and
// while loading it holds the photo's place so the page does not jump.
export function DrinkOfTheDayHero({ localDate }: { readonly localDate: string | null }) {
  const { t } = useTranslation();
  const { data: recipe, isPending } = useHomeDrinkOfTheDay(localDate);

  return (
    <PanelHeader title={<Brand />}>
      {recipe ? (
        <DailyDrink recipe={recipe} />
      ) : isPending ? (
        <LoadingDrink />
      ) : (
        <View style={styles.fallback}>
          <Button variant="inverse" onPress={() => goToTab("/search")}>
            {t("search.title")}
          </Button>
        </View>
      )}
    </PanelHeader>
  );
}

function LoadingDrink() {
  const theme = useTheme();
  return (
    <View style={[styles.daily, styles.loading]} accessibilityElementsHidden>
      <View style={[styles.outline, { borderColor: theme.borderSubtle }]}>
        <View style={[styles.photo, styles.loadingPhoto, { backgroundColor: theme.surface }]} />
      </View>
    </View>
  );
}

const PHOTO_WIDTH = 228;
const PHOTO_HEIGHT = 248;
const OUTLINE_GAP = Spacing.two;
const OUTLINE_WIDTH = PHOTO_WIDTH + 2 * OUTLINE_GAP + 2;
// The photo, its outline, the label, a one line name, and the buttons.
const DAILY_HEIGHT = 440;

const styles = StyleSheet.create({
  brand: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.two,
  },
  mark: {
    width: 28,
    height: 28,
  },
  daily: {
    alignItems: "center",
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
  },
  loading: {
    minHeight: DAILY_HEIGHT,
  },
  link: {
    alignItems: "center",
  },
  outline: {
    width: OUTLINE_WIDTH,
    paddingTop: OUTLINE_GAP,
    paddingHorizontal: OUTLINE_GAP,
    borderWidth: 1,
    borderBottomWidth: 0,
    borderTopLeftRadius: OUTLINE_WIDTH / 2,
    borderTopRightRadius: OUTLINE_WIDTH / 2,
  },
  photo: {
    width: PHOTO_WIDTH,
    height: PHOTO_HEIGHT,
  },
  loadingPhoto: {
    borderTopLeftRadius: PHOTO_WIDTH / 2,
    borderTopRightRadius: PHOTO_WIDTH / 2,
  },
  label: {
    marginTop: Spacing.three,
  },
  name: {
    textAlign: "center",
  },
  actions: {
    flexDirection: "row",
    alignItems: "center",
    gap: Spacing.three,
  },
  heart: {
    borderWidth: 1,
    borderRadius: Radii.full,
  },
  fallback: {
    alignItems: "flex-start",
    paddingHorizontal: Spacing.four,
  },
});
