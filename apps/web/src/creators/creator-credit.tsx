"use client";

import { useTranslations } from "next-intl";
import { buildCreatorCreditTappedEvent, type RecipeCredit } from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { useRecipeCreatorPublicId } from "./use-creator-page";

export interface CreatorCreditProps {
  recipeId: string;
  credit: RecipeCredit;
  /** The guest's view from the server render; the browser asks again as the viewer. */
  serverPublicId: string | null;
}

/**
 * Spec 0110 AC-4, AC-11: "Submitted by {name}" links to the creator page
 * while that page is shown to this viewer; otherwise it stays plain text, as
 * spec 0064 AC-16 defines it. "A community member" never links.
 */
export function CreatorCredit({ recipeId, credit, serverPublicId }: CreatorCreditProps) {
  const tRecipe = useTranslations("recipe");
  const { data: publicId } = useRecipeCreatorPublicId(
    recipeId,
    serverPublicId,
    credit.kind === "named",
  );

  if (credit.kind !== "named") {
    return (
      <Text variant="bodySmall" muted>
        {tRecipe("submittedByCommunity")}
      </Text>
    );
  }

  const label = tRecipe("submittedBy", { name: credit.name });
  return (
    <Text variant="bodySmall" muted>
      {publicId ? (
        // The locale aware Link adds the locale prefix (creatorPagePath's shape).
        <Link
          href={`/creators/${publicId}`}
          onClick={() => {
            // AC-17: the recipe being viewed and the page it opens, no name.
            const event = buildCreatorCreditTappedEvent({
              recipe_id: recipeId,
              public_id: publicId,
            });
            track(event.name, event.properties);
          }}
          className="underline hover:text-text"
        >
          {label}
        </Link>
      ) : (
        label
      )}
    </Text>
  );
}
