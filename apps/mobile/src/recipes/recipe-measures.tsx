import { useState } from "react";
import { StyleSheet, View } from "react-native";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { BatchPanel } from "@/recipes/batch-panel";
import { IngredientList } from "@/recipes/ingredient-list";
import type {
  BatchUnit,
  ConvertibleUnit,
  RecipeIngredientDetail,
  RecipeMethod,
} from "@bartendingapp/shared";
import { useMocktail } from "./mocktail-context";
import { MocktailHeader, MocktailSwitch } from "./mocktail-controls";

export interface RecipeMeasuresProps {
  recipeId: string;
  method: RecipeMethod | null;
  ingredients: readonly RecipeIngredientDetail[];
}

const NO_PICK = () => undefined;

/**
 * Holds the recipe screen's unit state (spec 0035 AC-6): the single serving
 * toggle unit (oz on every mount, spec 0021 AC-4) and the batch unit, which
 * follows the toggle until the bartender picks one. The screen renders this
 * keyed by recipe id, so opening a different recipe resets both, and the
 * batch panel's part size with them. With "Make it a mocktail" on (spec
 * 0076), the list and the batch panel show the mocktail lines.
 */
export function RecipeMeasures({ recipeId, method, ingredients }: RecipeMeasuresProps) {
  const [toggleUnit, setToggleUnit] = useState<ConvertibleUnit>("oz");
  const [pickedBatchUnit, setPickedBatchUnit] = useState<BatchUnit | null>(null);
  const mocktail = useMocktail();
  const version = mocktail?.version ?? null;

  return (
    <>
      <View style={styles.section}>
        <Text variant="heading">Ingredients</Text>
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
      </View>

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

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
});
