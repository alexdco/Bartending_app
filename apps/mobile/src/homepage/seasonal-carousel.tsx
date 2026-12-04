import { useRouter } from "expo-router";

import { RecipeCard } from "@/recipes/recipe-card";
import { Carousel } from "./carousel";
import { useHomeSeasonalCollection } from "./use-homepage-data";

// Spec 0080 AC-5: the seasonal row directly under the daily card. Its title
// opens the full collection screen (AC-12). Optional row, so pending, failed,
// or empty renders nothing (AC-15); no collection qualifying also renders
// nothing (AC-6).
export function SeasonalCarousel({ localDate }: { localDate: string | null }) {
  const router = useRouter();
  const { data: collection, isSuccess } = useHomeSeasonalCollection(localDate);

  if (!isSuccess || collection === null || collection.recipes.length === 0) {
    return null;
  }

  return (
    <Carousel
      title={collection.name}
      onTitlePress={() =>
        router.push({ pathname: "/seasonal/[slug]", params: { slug: collection.slug } })
      }
      data={[...collection.recipes]}
      keyExtractor={(recipe) => recipe.id}
      renderItem={(recipe) => <RecipeCard recipe={recipe} />}
    />
  );
}
