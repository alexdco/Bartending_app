import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";
import { useRouter } from "expo-router";

import { Spacing } from "@/constants/theme";
import { Chip } from "@/components/chip";
import { Text } from "@/components/text";
import { SaveToCollection } from "@/collections/save-to-collection";
import { FavoriteToggle } from "@/favorites/favorite-toggle";
import { useAddFavorite, useRemoveFavorite } from "@/favorites/use-favorite-mutations";
import { RecipeRating } from "@/ratings/recipe-rating";
import {
  buildCreatorCreditTappedEvent,
  THECOCKTAILDB_CREDIT_URL,
  type RecipeDetail,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { ExternalLink } from "@/components/external-link";
import { useIsOnline } from "@/offline/online-status";
import { alcoholicStatusLabel } from "./format";
import { RecipeImage } from "./recipe-image";
import { RecipeShareButton } from "./recipe-share-button";
import { StrengthLine } from "./strength-line";

export interface RecipeDetailHeaderProps {
  recipe: RecipeDetail;
}

export function RecipeDetailHeader({ recipe }: RecipeDetailHeaderProps) {
  const { t } = useTranslation();
  const addFavorite = useAddFavorite();
  const removeFavorite = useRemoveFavorite();
  const [isFavorited, setIsFavorited] = useState(recipe.isFavorited);
  // Spec 0114 AC-9: a refetch (such as the one on reconnect) corrects the
  // heart (state adjusted while rendering, so no extra effect pass).
  const [syncedFrom, setSyncedFrom] = useState(recipe.isFavorited);
  if (syncedFrom !== recipe.isFavorited) {
    setSyncedFrom(recipe.isFavorited);
    setIsFavorited(recipe.isFavorited);
  }
  const online = useIsOnline();
  const router = useRouter();
  const basedOn = recipe.basedOn;
  const creatorPublicId = recipe.creatorPublicId;

  const handleToggle = () => {
    const nextIsFavorited = !isFavorited;
    setIsFavorited(nextIsFavorited);

    const mutation = nextIsFavorited ? addFavorite : removeFavorite;
    mutation.mutate({ recipeId: recipe.id }, { onError: () => setIsFavorited(!nextIsFavorited) });
  };

  return (
    <View style={styles.container}>
      <View style={styles.imageWrapper}>
        <RecipeImage uri={recipe.imageUrl} style={styles.image} accessibilityLabel={recipe.name} />
        <View style={styles.toggleOverlay}>
          <RecipeShareButton recipe={recipe} />
          {/* Spec 0073 AC-4: beside the favorite heart and Share. */}
          <SaveToCollection recipeId={recipe.id} recipeName={recipe.name} disabled={!online} />
          {/* Spec 0114 AC-9: offline it shows the saved state, disabled. */}
          <FavoriteToggle
            recipeName={recipe.name}
            isFavorited={isFavorited}
            disabled={!online || addFavorite.isPending || removeFavorite.isPending}
            unavailableLabel={online ? undefined : t("offline.unavailable")}
            onToggle={handleToggle}
          />
        </View>
      </View>
      <Text variant="display">{recipe.name}</Text>
      <View style={styles.chips}>
        <Chip>{alcoholicStatusLabel(recipe.alcoholicStatus)}</Chip>
        {recipe.glass && <Chip>{recipe.glass}</Chip>}
        {/* Spec 0078 AC-1: the strength estimate follows the status and glass chips.
            Keyed by recipe so its info panel closes when the recipe changes (AC-6). */}
        <StrengthLine key={recipe.id} recipe={recipe} />
      </View>
      {/* Spec 0114 AC-8: rating needs the network, hidden offline. */}
      {online && <RecipeRating recipeId={recipe.id} />}
      {/* Spec 0064 AC-16: the name is read live from the author's profile.
          Spec 0110 AC-4, AC-11: it opens their creator page while that page is
          shown to this reader (the detail is fetched with their session).
          Spec 0114 AC-8: plain text offline. */}
      {recipe.credit &&
        (recipe.credit.kind === "named" && creatorPublicId && online ? (
          <Text
            variant="bodySmall"
            muted
            accessibilityRole="link"
            style={styles.credit}
            onPress={() => {
              const event = buildCreatorCreditTappedEvent({
                recipe_id: recipe.id,
                public_id: creatorPublicId,
              });
              track(event.name, event.properties);
              router.push({
                pathname: "/creator/[publicId]",
                params: { publicId: creatorPublicId },
              });
            }}
          >
            {t("recipe.submittedBy", { name: recipe.credit.name })}
          </Text>
        ) : (
          <Text variant="bodySmall" muted>
            {recipe.credit.kind === "named"
              ? t("recipe.submittedBy", { name: recipe.credit.name })
              : t("recipe.submittedByCommunity")}
          </Text>
        ))}
      {/* Spec 0083 AC-17: present only while the original is visible to this reader. */}
      {basedOn &&
        (online ? (
          <Text
            variant="bodySmall"
            muted
            accessibilityRole="link"
            style={styles.credit}
            onPress={() => router.push({ pathname: "/recipe/[id]", params: { id: basedOn.id } })}
          >
            {t("recipe.riffOn", { recipe: basedOn.name })}
          </Text>
        ) : (
          <Text variant="bodySmall" muted>
            {t("recipe.riffOn", { recipe: basedOn.name })}
          </Text>
        ))}
      {recipe.isCocktailDbRecipe && (
        <ExternalLink href={THECOCKTAILDB_CREDIT_URL} accessibilityRole="link">
          <Text variant="bodySmall" muted style={styles.credit}>
            {t("recipe.cocktailDbCredit")}
          </Text>
        </ExternalLink>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    gap: Spacing.three,
  },
  imageWrapper: {
    width: "100%",
    aspectRatio: 16 / 9,
  },
  image: {
    width: "100%",
    aspectRatio: 16 / 9,
  },
  toggleOverlay: {
    position: "absolute",
    top: Spacing.two,
    right: Spacing.two,
    flexDirection: "row",
    gap: Spacing.two,
  },
  credit: {
    textDecorationLine: "underline",
  },
  chips: {
    flexDirection: "row",
    flexWrap: "wrap",
    alignItems: "center",
    gap: Spacing.two,
  },
});
