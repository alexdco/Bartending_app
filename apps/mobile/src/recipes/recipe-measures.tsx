import { useState } from "react";
import { StyleSheet, View } from "react-native";
import { useTranslation } from "react-i18next";

import { Text } from "@/components/text";
import { Spacing } from "@/constants/theme";
import { BatchPanel } from "@/recipes/batch-panel";
import { IngredientList } from "@/recipes/ingredient-list";
import { useRecipeVersionSelection } from "@/recipe-versions/recipe-version-context";
import {
  MakeMyVersionButton,
  RemovedLines,
  SaveAsVersionButton,
  VersionHeader,
} from "@/recipe-versions/version-header";
import { VersionSwitcher } from "@/recipe-versions/version-switcher";
import {
  validateServings,
  type BatchUnit,
  type ConvertibleUnit,
  type GuidedRecipeInput,
  type Locale,
  type RecipeIngredientDetail,
  type RecipeMethod,
} from "@bartendingapp/shared";
import { GlossaryText } from "@/glossary/glossary-text";
import { useGlossary } from "@/glossary/use-glossary";
import { MakeItButton } from "@/guided-mode/make-it-button";
import { useIsOnline } from "@/offline/online-status";
import { useMocktail } from "./mocktail-context";
import { MocktailHeader, MocktailInstructionsNote, MocktailSwitch } from "./mocktail-controls";

export interface RecipeMeasuresProps {
  recipeId: string;
  recipeName: string;
  method: RecipeMethod | null;
  ingredients: readonly RecipeIngredientDetail[];
  /** What guided mode reads of the recipe, so its button can find a saved place (spec 0103 AC-12). */
  guidedRecipe: GuidedRecipeInput;
  /** The recipe is alcohol free: home swaps never list alcohol (spec 0111 AC-3). */
  alcoholFree: boolean;
}

const NO_PICK = () => undefined;
const NO_PICKS = {};

/**
 * Holds the recipe screen's unit state (spec 0035 AC-6): the single serving
 * toggle unit (oz on every mount, spec 0021 AC-4) and the batch unit, which
 * follows the toggle until the bartender picks one. The screen renders this
 * keyed by recipe id, so opening a different recipe resets both, and the
 * batch panel's part size with them. With "Make it a mocktail" on (spec
 * 0076), the list and the batch panel show the mocktail lines. With a recipe
 * version selected (spec 0083), they show the version's lines, and the
 * mocktail switch is hidden.
 */
export function RecipeMeasures({
  recipeId,
  recipeName,
  method,
  ingredients,
  guidedRecipe,
  alcoholFree,
}: RecipeMeasuresProps) {
  const [toggleUnit, setToggleUnit] = useState<ConvertibleUnit>("oz");
  const [pickedBatchUnit, setPickedBatchUnit] = useState<BatchUnit | null>(null);
  // Held here so guided mode can carry it (spec 0103 AC-1).
  const [servingsInput, setServingsInput] = useState("");
  const mocktail = useMocktail();
  const versionState = useRecipeVersionSelection();
  const selectedVersion = versionState?.selected ?? null;
  const versionLines = versionState?.selectedLines ?? null;
  const diff = versionState?.diff ?? null;
  const mocktailVersion = selectedVersion ? null : (mocktail?.version ?? null);
  // Spec 0114 AC-8: offline the version picker and the controls that open
  // the version editor are hidden (versions need the network).
  const online = useIsOnline();

  return (
    <>
      <View style={styles.section}>
        <Text variant="heading" accessibilityRole="header">
          Ingredients
        </Text>
        {online && <VersionSwitcher recipeName={recipeName} />}
        {selectedVersion ? (
          <VersionHeader version={selectedVersion} recipeId={recipeId} recipeName={recipeName} />
        ) : (
          mocktail?.eligible && (
            <>
              <MocktailSwitch enabled={mocktail.enabled} onChange={mocktail.setEnabled} />
              <MocktailHeader version={mocktailVersion} />
              {/* Spec 0083 AC-11: keep the mocktail as shown as a version. */}
              {mocktail.enabled && online && (
                <SaveAsVersionButton
                  recipeId={recipeId}
                  start={{ kind: "mocktail", picks: mocktail.picks }}
                />
              )}
            </>
          )
        )}
        {/* Spec 0103 AC-1: directly above the ingredient list. */}
        <MakeItButton
          recipe={guidedRecipe}
          unit={toggleUnit}
          servings={servingsInput === "" ? null : validateServings(servingsInput)}
          version={selectedVersion}
          mocktail={mocktailVersion}
          picks={mocktail?.picks ?? NO_PICKS}
        />
        <IngredientList
          ingredients={versionLines ?? ingredients}
          mocktail={mocktailVersion}
          onPick={mocktail?.pick ?? NO_PICK}
          unit={toggleUnit}
          onUnitChange={setToggleUnit}
          versionMarks={diff ? diff.lines.map((line) => line.mark) : undefined}
          alcoholFree={alcoholFree}
        />
        {diff && <RemovedLines names={diff.removed.map((line) => line.name)} />}
        {!selectedVersion && online && <MakeMyVersionButton recipeId={recipeId} />}
      </View>

      <BatchPanel
        recipeId={recipeId}
        method={method}
        ingredients={versionLines ?? (mocktailVersion ? mocktailVersion.lines : ingredients)}
        unit={pickedBatchUnit ?? toggleUnit}
        onUnitChange={setPickedBatchUnit}
        servingsInput={servingsInput}
        onServingsInputChange={setServingsInput}
      />
    </>
  );
}

/**
 * The instructions section: the selected version's (plain text, line breaks
 * kept, spec 0083 AC-3) or the recipe's, with the mocktail note above.
 */
export function RecipeInstructions({
  instructions,
  instructionsLocale,
}: {
  instructions: string;
  /** The language the instructions are written in (spec 0084 AC-4). */
  instructionsLocale: Locale;
}) {
  const { t } = useTranslation();
  const selected = useRecipeVersionSelection()?.selected ?? null;
  const glossaryTerms = useGlossary(instructionsLocale);

  return (
    <View style={styles.section}>
      <Text variant="heading" accessibilityRole="header">
        {t("recipe.instructions")}
      </Text>
      {/* A selected version turns the mocktail view off, so the note never shows with it. */}
      <MocktailInstructionsNote />
      {/* Spec 0084 AC-11: a selected version shows its plain text. */}
      {selected ? (
        <Text variant="body">{selected.instructions}</Text>
      ) : (
        <GlossaryText
          text={instructions}
          terms={glossaryTerms}
          locale={instructionsLocale}
          surface="recipe"
        />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  section: {
    gap: Spacing.two,
  },
});
