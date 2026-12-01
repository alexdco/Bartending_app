"use client";

import { useState, type ReactNode } from "react";
import { Text } from "@/components/text";
import type {
  BatchUnit,
  ConvertibleUnit,
  RecipeIngredientDetail,
  RecipeMethod,
} from "@bartendingapp/shared";
import { BatchPanel } from "@/recipes/batch-panel";
import { IngredientList } from "@/recipes/ingredient-list";
import { MocktailHeader, MocktailInstructionsNote, MocktailSwitch } from "./mocktail-controls";
import { useMocktail } from "./mocktail-context";

export interface RecipeMeasuresProps {
  recipeId: string;
  method: RecipeMethod | null;
  ingredients: RecipeIngredientDetail[];
  ingredientsHeading: string;
  /** Rendered between the ingredient list and the batch panel, as the page lays them out. */
  instructions: ReactNode;
}

const NO_PICK = () => undefined;

/**
 * Holds the recipe page's unit state (spec 0035 AC-6): the single serving
 * toggle unit (oz on every mount, spec 0021 AC-4) and the batch unit, which
 * follows the toggle until the bartender picks one. The page renders this
 * keyed by recipe id, so opening a different recipe resets both, and the
 * batch panel's part size with them. With "Make it a mocktail" on (spec
 * 0076), the list and the batch panel show the mocktail lines.
 */
export function RecipeMeasures({
  recipeId,
  method,
  ingredients,
  ingredientsHeading,
  instructions,
}: RecipeMeasuresProps) {
  const [toggleUnit, setToggleUnit] = useState<ConvertibleUnit>("oz");
  const [pickedBatchUnit, setPickedBatchUnit] = useState<BatchUnit | null>(null);
  const mocktail = useMocktail();
  const version = mocktail?.version ?? null;

  return (
    <>
      <section className="flex flex-col gap-two">
        <Text variant="heading" as="h2">
          {ingredientsHeading}
        </Text>
        {mocktail?.eligible && (
          <>
            <MocktailSwitch enabled={mocktail.enabled} onChange={mocktail.setEnabled} />
            <MocktailHeader version={version} />
          </>
        )}
        <IngredientList
          ingredients={ingredients}
          mocktail={version}
          onPick={mocktail?.pick ?? NO_PICK}
          unit={toggleUnit}
          onUnitChange={setToggleUnit}
        />
      </section>

      {version && <MocktailInstructionsNote />}
      {instructions}

      {/* Spec 0071 AC-7: the batch panel hides its own controls in print. */}
      <BatchPanel
        recipeId={recipeId}
        method={method}
        ingredients={version ? version.lines : ingredients}
        unit={pickedBatchUnit ?? toggleUnit}
        onUnitChange={setPickedBatchUnit}
      />
    </>
  );
}
