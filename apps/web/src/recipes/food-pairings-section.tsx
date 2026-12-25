import { getTranslations } from "next-intl/server";
import type { RecipeDetail } from "@bartendingapp/shared";
import { Text } from "@/components/text";

export interface FoodPairingsSectionProps {
  recipe: Pick<RecipeDetail, "foodPairings">;
}

/**
 * Pairs well with (spec 0085): the recipe's 2 or 3 foods in rank order, as
 * plain text in a semantic list (AC-1, AC-4). Server rendered and printed;
 * renders nothing at all when the recipe has no pairings. It reads the
 * catalog recipe, never the version context, so the My version tab shows the
 * original's pairings (AC-3).
 */
export async function FoodPairingsSection({ recipe }: FoodPairingsSectionProps) {
  if (recipe.foodPairings.length === 0) return null;
  const t = await getTranslations("recipe.foodPairings");

  return (
    <section className="flex flex-col gap-two">
      <Text variant="heading" as="h2">
        {t("heading")}
      </Text>
      <ul className="flex flex-wrap gap-x-two">
        {recipe.foodPairings.map((pairing, index) => (
          <Text key={pairing.id} variant="body" as="li">
            {index > 0 ? (
              <span aria-hidden="true" className="me-two">
                ·
              </span>
            ) : null}
            {pairing.name}
          </Text>
        ))}
      </ul>
    </section>
  );
}
