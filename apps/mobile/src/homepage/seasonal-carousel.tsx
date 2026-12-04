import { RecipeCard } from "@/recipes/recipe-card";
import { Carousel } from "./carousel";
import { useHomeSeasonalCollection } from "./use-homepage-data";

// Spec 0080 AC-5: the seasonal row directly under the daily card. Optional
// row, so pending, failed, or empty renders nothing (AC-15); no collection
// qualifying also renders nothing (AC-6).
//
// The title press that opens the collection screen lands with that screen
// (build plan task 5, AC-12): typed routes refuse /seasonal/[slug] until the
// route file exists. Carousel already takes onTitlePress for it.
export function SeasonalCarousel({ localDate }: { localDate: string | null }) {
  const { data: collection, isSuccess } = useHomeSeasonalCollection(localDate);

  if (!isSuccess || collection === null || collection.recipes.length === 0) {
    return null;
  }

  return (
    <Carousel
      title={collection.name}
      data={[...collection.recipes]}
      keyExtractor={(recipe) => recipe.id}
      renderItem={(recipe) => <RecipeCard recipe={recipe} />}
    />
  );
}
