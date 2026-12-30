"use client";

import { useState, type ReactNode } from "react";
import { useTranslations } from "next-intl";
import { Text } from "@/components/text";
import {
  validateServings,
  type BatchUnit,
  type ConvertibleUnit,
  type GuidedRecipeInput,
  type RecipeIngredientDetail,
  type RecipeMethod,
} from "@bartendingapp/shared";
import { MakeItButton } from "@/guided-mode/make-it-button";
import { BatchPanel } from "@/recipes/batch-panel";
import { IngredientList } from "@/recipes/ingredient-list";
import { useRecipeVersionSelection } from "@/recipe-versions/recipe-version-context";
import {
  MakeMyVersionLink,
  RemovedLines,
  SaveAsVersionLink,
  VersionHeader,
} from "@/recipe-versions/version-header";
import { VersionSwitcher } from "@/recipe-versions/version-switcher";
import { MocktailHeader, MocktailInstructionsNote, MocktailSwitch } from "./mocktail-controls";
import { useMocktail } from "./mocktail-context";

export interface RecipeMeasuresProps {
  recipeId: string;
  /** Translated recipe name, for the version header and switcher label (spec 0083). */
  recipeName: string;
  /** The recipe's canonical slug path, for the version editor links (spec 0083). */
  slugPath: string;
  method: RecipeMethod | null;
  ingredients: RecipeIngredientDetail[];
  ingredientsHeading: string;
  /** Rendered between the ingredient list and the batch panel, as the page lays them out. */
  instructions: ReactNode;
  /** The recipe is alcohol free: home swaps never list alcohol (spec 0111 AC-3). */
  alcoholFree: boolean;
  /** What guided mode reads of the recipe, so its button can find a saved place (spec 0103 AC-12). */
  guidedRecipe: GuidedRecipeInput;
}

const NO_PICK = () => undefined;
const NO_PICKS = {};

/**
 * Holds the recipe page's unit state (spec 0035 AC-6): the single serving
 * toggle unit (oz on every mount, spec 0021 AC-4) and the batch unit, which
 * follows the toggle until the bartender picks one. The page renders this
 * keyed by recipe id, so opening a different recipe resets both, and the
 * batch panel's part size with them. With "Make it a mocktail" on (spec
 * 0076), the list and the batch panel show the mocktail lines. With a
 * recipe version selected (spec 0083), they show the version's lines and
 * instructions, and the mocktail switch is hidden.
 */
export function RecipeMeasures({
  recipeId,
  recipeName,
  slugPath,
  method,
  ingredients,
  ingredientsHeading,
  instructions,
  guidedRecipe,
  alcoholFree,
}: RecipeMeasuresProps) {
  const t = useTranslations("recipe");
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

  return (
    <>
      <section className="flex flex-col gap-two">
        <Text variant="heading" as="h2">
          {ingredientsHeading}
        </Text>
        <VersionSwitcher recipeName={recipeName} />
        {selectedVersion ? (
          <VersionHeader
            version={selectedVersion}
            recipeId={recipeId}
            recipeName={recipeName}
            slugPath={slugPath}
          />
        ) : (
          mocktail?.eligible && (
            <>
              <MocktailSwitch enabled={mocktail.enabled} onChange={mocktail.setEnabled} />
              <MocktailHeader version={mocktailVersion} />
              {/* Spec 0083 AC-11: keep the mocktail as shown as a version. */}
              {mocktail.enabled && (
                <SaveAsVersionLink
                  slugPath={slugPath}
                  start={{ kind: "mocktail", picks: mocktail.picks }}
                />
              )}
            </>
          )
        )}
        {/* Spec 0083 AC-7, AC-19: print always shows the original, never a version. */}
        {selectedVersion && (
          <div className="hidden print:block">
            <IngredientList
              ingredients={ingredients}
              mocktail={null}
              onPick={NO_PICK}
              unit={toggleUnit}
              onUnitChange={setToggleUnit}
              alcoholFree={alcoholFree}
              homeSwaps={false}
            />
          </div>
        )}
        {/* Spec 0103 AC-1: directly above the ingredient list. */}
        <MakeItButton
          recipe={guidedRecipe}
          slugPath={slugPath}
          unit={toggleUnit}
          servings={servingsInput === "" ? null : validateServings(servingsInput)}
          version={selectedVersion}
          mocktail={mocktailVersion}
          picks={mocktail?.picks ?? NO_PICKS}
        />
        <div className={selectedVersion ? "contents print:hidden" : "contents"}>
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
        </div>
        {!selectedVersion && <MakeMyVersionLink slugPath={slugPath} />}
      </section>

      {mocktailVersion && <MocktailInstructionsNote />}
      {selectedVersion ? (
        <section className="flex flex-col gap-two print:hidden">
          <Text variant="heading" as="h2">
            {t("instructions")}
          </Text>
          {/* Plain text with line breaks kept, never HTML (spec 0083 AC-3). */}
          <Text variant="body" className="whitespace-pre-line">
            {selectedVersion.instructions}
          </Text>
        </section>
      ) : null}
      {selectedVersion ? <div className="hidden print:block">{instructions}</div> : instructions}

      {/* Spec 0071 AC-7: the batch panel hides its own controls in print.
          A version's batch never prints (spec 0083 AC-19). */}
      <div className={selectedVersion ? "contents print:hidden" : "contents"}>
        <BatchPanel
          recipeId={recipeId}
          method={method}
          ingredients={versionLines ?? (mocktailVersion ? mocktailVersion.lines : ingredients)}
          unit={pickedBatchUnit ?? toggleUnit}
          onUnitChange={setPickedBatchUnit}
          servingsInput={servingsInput}
          onServingsInputChange={setServingsInput}
        />
      </div>
    </>
  );
}
