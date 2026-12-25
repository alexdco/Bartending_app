"use client";

import { useTranslations } from "next-intl";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { RecipeCard } from "@/recipes/recipe-card";
import { useSimilarRecipes } from "./use-similar-recipes";
import { buildSimilarDrinkClickedEvent } from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { useTasteEventContext } from "@/taste-profile/use-taste-profile";

/**
 * Spec 0081 AC-17: up to 6 similar drinks, directly above "You may also
 * like". No See more. Not rendered when there are no rows; a retryable error
 * on a real fetch failure.
 */
export function SimilarRecipesSection({ recipeId }: { recipeId: string }) {
  const t = useTranslations("similarDrinks");
  const tCommon = useTranslations("common");
  const { data, error, isPending, refetch, hasTasteProfile } = useSimilarRecipes(recipeId);
  const eventContext = useTasteEventContext();

  if (!error && !isPending && data.length === 0) return null;

  return (
    <section className="flex flex-col gap-three" aria-labelledby="similar-drinks-title">
      <div className="flex flex-col gap-one">
        <Text variant="heading" as="h2" id="similar-drinks-title">
          {t("title")}
        </Text>
        <Text variant="body" muted>
          {hasTasteProfile ? t("subtitleTuned") : t("subtitle")}
        </Text>
      </div>

      {error ? (
        <EmptyState
          title={tCommon("somethingWentWrong")}
          description={t("loadError")}
          action={<Button onClick={() => refetch()}>{tCommon("retry")}</Button>}
        />
      ) : isPending ? (
        <div className="flex justify-center py-six">
          <Spinner label={t("loading")} />
        </div>
      ) : (
        <div className="grid grid-cols-2 gap-three sm:grid-cols-3">
          {data.map((recipe, index) => (
            <RecipeCard
              key={recipe.id}
              recipe={{
                id: recipe.id,
                name: recipe.name,
                baseName: recipe.baseName,
                imageUrl: recipe.imageUrl,
                alcoholicStatus: recipe.alcoholicStatus,
              }}
              onOpen={() => {
                // Spec 0081 AC-22: the position is 1 based.
                const event = buildSimilarDrinkClickedEvent(
                  { fromRecipeId: recipeId, toRecipeId: recipe.id, position: index + 1 },
                  eventContext,
                );
                track(event.name, event.properties);
              }}
            />
          ))}
        </div>
      )}
    </section>
  );
}
