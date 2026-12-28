"use client";

import { useId, useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { useQueryClient } from "@tanstack/react-query";
import {
  ALCOHOLIC_STATUS_CHOICES,
  ADMIN_NO_METHOD,
  DRINK_STYLES,
  EXTRA_TOOLS,
  FOOD_GROUPS,
  NON_DEFAULT_LOCALES,
  RECIPE_METHODS,
  TASTE_AXES,
  isAdminMethodPick,
  loadedMethodPick,
  normalizeTagName,
  saveAdminRecipe,
  setRecipeImage,
  shouldSetExtraTools,
  shouldSetMethod,
  splitIngredientLines,
  splitNameList,
  uploadRecipeImage,
  validateAdminRecipeForm,
  type AdminAlcoholicStatus,
  type AdminMethodPick,
  type AdminRecipeDetail,
  type AdminRecipeFormFlavor,
  type AdminRecipeFormIngredient,
  type AdminRecipeFormTag,
  type AdminRecipeFormValues,
  type ExtraTool,
  type AdminRecipeValidationError,
  type DrinkStyle,
  type FoodGroup,
  type SetRecipeImageError,
  type TasteAxis,
  type UploadRecipeImageError,
} from "@bartendingapp/shared";
import { Link, useRouter } from "@/i18n/navigation";
import { supabase } from "@/lib/supabase";
import { Button } from "@/components/button";
import { Input } from "@/components/input";
import { Text } from "@/components/text";
import { alcoholicStatusKey } from "@/recipes/format";
import {
  adminFlavorNamesQueryKey,
  useAdminFlavorNames,
  useAdminGlassNames,
  useAdminIngredientSuggestions,
  useAdminTagNames,
  usePairingFoods,
} from "./use-admin-recipe-suggestions";
import { NoteField } from "./note-field";
import { RecipeImageField, type RecipeImageChange } from "./recipe-image-field";
import { TranslationNotesSection } from "./translation-notes-section";

type AdminTranslator = ReturnType<typeof useTranslations<"admin">>;

function errorFor(
  t: AdminTranslator,
  errors: AdminRecipeValidationError[],
  field: AdminRecipeValidationError["field"],
): string | undefined {
  const match = errors.find((error) => error.field === field);

  if (!match) return undefined;

  switch (match.reason) {
    case "required":
      return field === "method" ? t("errorMethodRequired") : t("errorRequired");
    case "too_long":
      return field === "name"
        ? t("errorNameTooLong")
        : field === "instructions"
          ? t("errorInstructionsTooLong")
          : t("errorNoteTooLong");
    case "invalid":
      return field === "drinkStyle"
        ? t("errorInvalidDrinkStyle")
        : field === "method"
          ? t("errorInvalidMethod")
          : field === "fameScore"
            ? t("errorInvalidFameScore")
            : t("errorInvalidStatus");
    case "needs_style":
      return t("errorNoteNeedsStyle");
    case "count":
      return t("errorFoodPairingsCount");
    default:
      return t("errorNoIngredients");
  }
}

function uploadErrorMessage(
  t: AdminTranslator,
  reason: Exclude<UploadRecipeImageError["reason"], "request_failed">,
): string {
  switch (reason) {
    case "forbidden":
      return t("imageErrorNotAdmin");
    case "too_large":
      return t("imageErrorEncodedTooLarge");
    case "wrong_type":
      return t("imageErrorWebpUnsupported");
  }
}

function setErrorMessage(
  t: AdminTranslator,
  reason: Exclude<SetRecipeImageError["reason"], "request_failed">,
): string {
  switch (reason) {
    case "not admin":
      return t("imageErrorNotAdmin");
    case "recipe not found":
      return t("imageErrorRecipeNotFound");
    case "invalid image url":
    case "image files missing":
      return t("imageErrorFilesMissing");
  }
}

/** English group labels, like the English food names in the select (spec 0085 AC-12). */
const FOOD_GROUP_LABELS: Record<FoodGroup, string> = {
  snack: "Snack",
  cheese: "Cheese",
  seafood: "Seafood",
  meat: "Meat",
  vegetarian: "Vegetarian",
  dessert: "Dessert",
};

const PAIRING_SLOT_COUNT = 3;

/** The loaded ids spread over the three slots, empty slots as null. */
const toPairingSlots = (ids: readonly string[]): (string | null)[] =>
  Array.from({ length: PAIRING_SLOT_COUNT }, (_, index) => ids[index] ?? null);

function flavorKey(flavors: readonly { name: string }[]): string {
  const names = flavors.map((f) => normalizeTagName(f.name)).filter((n) => n.length > 0);
  return [...new Set(names)].sort().join("|");
}

function sameFlavorNames(a: readonly { name: string }[], b: readonly { name: string }[]): boolean {
  return flavorKey(a) === flavorKey(b);
}

/** Starting values for a new recipe, e.g. a recipe submission under review (spec 0064 AC-11). */
export type AdminRecipePrefill = Partial<
  Pick<
    AdminRecipeDetail,
    "name" | "instructions" | "glass" | "alcoholicStatus" | "ingredients" | "bartenderTip"
  >
>;

/** Null on success; otherwise field errors or a message to show above the button. */
export type AdminRecipeSubmitOutcome = {
  errors?: AdminRecipeValidationError[];
  message?: string;
} | null;

export interface AdminRecipeFormProps {
  /** Pass an existing recipe to pre fill the form for editing; omit to create. */
  existingRecipe?: AdminRecipeDetail;
  /** Pre fills a new recipe without editing an existing one. */
  prefill?: AdminRecipePrefill;
  /**
   * Replaces the default save (admin_upsert_recipe plus image) with the
   * caller's action, such as approving a submission. The image field is
   * hidden; the caller navigates on success.
   */
  onSubmitValues?: (values: AdminRecipeFormValues) => Promise<AdminRecipeSubmitOutcome>;
  submitLabel?: string;
  submittingLabel?: string;
}

export function AdminRecipeForm({
  existingRecipe,
  prefill,
  onSubmitValues,
  submitLabel,
  submittingLabel,
}: AdminRecipeFormProps) {
  const t = useTranslations("admin");
  const tCommon = useTranslations("common");
  const tStatus = useTranslations("alcoholicStatus");
  const tRecipe = useTranslations("recipe");
  const tMethods = useTranslations("methods");
  const tTaste = useTranslations("tasteProfile");
  const router = useRouter();
  const queryClient = useQueryClient();
  const [name, setName] = useState(existingRecipe?.name ?? prefill?.name ?? "");
  const [instructions, setInstructions] = useState(
    existingRecipe?.instructions ?? prefill?.instructions ?? "",
  );
  const [imageChange, setImageChange] = useState<RecipeImageChange>({ kind: "keep" });
  // A new recipe whose details saved but whose image did not: a retry saves
  // into this id instead of creating a second recipe.
  const [savedRecipeId, setSavedRecipeId] = useState<string | null>(null);
  const [glass, setGlass] = useState(existingRecipe?.glass ?? prefill?.glass ?? "");
  const [alcoholicStatus, setAlcoholicStatus] = useState<AdminAlcoholicStatus>(
    ((existingRecipe?.alcoholicStatus ?? prefill?.alcoholicStatus) as AdminAlcoholicStatus) ??
      "unknown",
  );
  const [region, setRegion] = useState(existingRecipe?.region ?? "");
  // Spec 0090 AC-3: the placeholder (null) until a pick; a recipe already set
  // or marked "No method" opens on that pick.
  const loadedMethod = existingRecipe ? loadedMethodPick(existingRecipe) : null;
  const [method, setMethod] = useState<AdminMethodPick | null>(loadedMethod);
  // Spec 0094 AC-4: the boxes open on the stored extra tools; a null (not
  // classified) value opens unticked and is always sent.
  const loadedExtraTools = existingRecipe?.extraTools ?? null;
  const [extraTools, setExtraTools] = useState<readonly ExtraTool[]>(loadedExtraTools ?? []);
  const [fameScore, setFameScore] = useState(
    existingRecipe?.fameScore == null ? "" : String(existingRecipe.fameScore),
  );
  const [ingredients, setIngredients] = useState<AdminRecipeFormIngredient[]>(
    existingRecipe?.ingredients.length
      ? existingRecipe.ingredients
      : prefill?.ingredients?.length
        ? prefill.ingredients
        : [{ name: "", measure: "" }],
  );
  const [tags, setTags] = useState<AdminRecipeFormTag[]>(
    existingRecipe?.tags.length ? existingRecipe.tags : [{ name: "" }],
  );
  // Rows loaded from the recipe are existing taste tags, so their axis is
  // never sent (spec 0081 AC-20).
  const [flavorProfile, setFlavorProfile] = useState<AdminRecipeFormFlavor[]>(
    existingRecipe?.flavorProfile.length
      ? existingRecipe.flavorProfile.map((flavor) => ({ name: flavor.name, axis: null }))
      : [{ name: "", axis: null }],
  );
  const [drinkStyle, setDrinkStyle] = useState<DrinkStyle | null>(
    existingRecipe?.drinkStyle ?? null,
  );
  const [drinkStyleNote, setDrinkStyleNote] = useState(existingRecipe?.drinkStyleNote ?? "");
  const [bartenderTip, setBartenderTip] = useState(
    existingRecipe?.bartenderTip ?? prefill?.bartenderTip ?? "",
  );
  const [presentationTip, setPresentationTip] = useState(existingRecipe?.presentationTip ?? "");
  const loadedFoodPairings = existingRecipe?.foodPairings ?? [];
  const [foodPairings, setFoodPairings] = useState(() => toPairingSlots(loadedFoodPairings));
  const [errors, setErrors] = useState<AdminRecipeValidationError[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [saveError, setSaveError] = useState<string | null>(null);
  const [activeIngredientIndex, setActiveIngredientIndex] = useState<number | null>(null);

  const ingredientListId = useId();
  const glassListId = useId();
  const tagListId = useId();
  const flavorListId = useId();
  const activeIngredientQuery =
    activeIngredientIndex === null ? "" : (ingredients[activeIngredientIndex]?.name ?? "");
  const { data: ingredientSuggestions = [] } = useAdminIngredientSuggestions(activeIngredientQuery);
  const { data: glassNames = [] } = useAdminGlassNames();
  const { data: tagNames = [] } = useAdminTagNames();
  const { data: flavorNames } = useAdminFlavorNames();
  // The approve path sets no pairings (spec 0085 AC-11), so it never loads the list.
  const showFoodPairings = !onSubmitValues;
  const { data: pairingFoods } = usePairingFoods(showFoodPairings);
  // Existing taste tags by normalized name, or null while the list loads or
  // fails: then no row shows the Counts as picker, so a slow list never makes
  // every name look new (spec 0081 AC-20).
  const knownFlavors = useMemo(
    () =>
      flavorNames
        ? new Map(flavorNames.map((flavor) => [normalizeTagName(flavor.name), flavor.tasteAxis]))
        : null,
    [flavorNames],
  );

  /**
   * Pasting a list ("½ oz RumChata" per line) fills one row per line,
   * replacing the row pasted into. A single line fills that row's name and
   * measure only when it has both; anything else pastes as plain text.
   */
  function handleIngredientPaste(index: number, event: React.ClipboardEvent<HTMLInputElement>) {
    const lines = splitIngredientLines(event.clipboardData.getData("text"));
    const fillsRows =
      lines.length > 1 ||
      (lines.length === 1 && lines[0].measure !== null && lines[0].name.length > 0);

    if (!fillsRows) return;

    event.preventDefault();
    const pasted = lines.map((line) => ({ name: line.name, measure: line.measure ?? "" }));
    setIngredients((current) => [
      ...current.slice(0, index),
      ...pasted,
      ...current.slice(index + 1),
    ]);
  }

  /**
   * Pasting a list of names (one per line or comma separated) into a tag or
   * flavor field fills one row per name, replacing the row pasted into. A
   * single name pastes as plain text.
   */
  function handleNameListPaste<Row>(
    rows: Row[],
    setRows: (next: Row[]) => void,
    toRow: (name: string) => Row,
    index: number,
    event: React.ClipboardEvent<HTMLInputElement>,
  ) {
    const names = splitNameList(event.clipboardData.getData("text"));

    if (names.length < 2) return;

    event.preventDefault();
    setRows([...rows.slice(0, index), ...names.map(toRow), ...rows.slice(index + 1)]);
  }

  /** The axis a row sends: only a new name may carry one (spec 0081 AC-20). */
  function flavorToSend(flavor: AdminRecipeFormFlavor): AdminRecipeFormFlavor {
    return knownFlavors?.has(normalizeTagName(flavor.name)) ? { ...flavor, axis: null } : flavor;
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    setIsSaving(true);
    setSaveError(null);

    const values: AdminRecipeFormValues = {
      recipeId: existingRecipe?.id ?? savedRecipeId,
      name,
      instructions,
      glass: glass || null,
      alcoholicStatus,
      region: region || null,
      ingredients,
      tags,
      // Unchanged means "leave it to the classifier": null doesn't replace or
      // lock the recipe's flavor profile.
      flavorProfile: sameFlavorNames(flavorProfile, existingRecipe?.flavorProfile ?? [])
        ? null
        : flavorProfile.map(flavorToSend),
      method,
      setMethod: shouldSetMethod(method, loadedMethod),
      extraTools,
      setExtraTools: shouldSetExtraTools(extraTools, loadedExtraTools),
      fameScore,
      drinkStyle,
      drinkStyleNote,
      bartenderTip,
      presentationTip,
      foodPairings,
      loadedFoodPairings,
    };

    if (onSubmitValues) {
      const validationErrors = validateAdminRecipeForm(values);
      if (validationErrors.length > 0) {
        setErrors(validationErrors);
        setIsSaving(false);
        return;
      }
      const outcome = await onSubmitValues(values);
      if (outcome === null) {
        // A save can create taste tags; the cached list would show them as new.
        void queryClient.invalidateQueries({ queryKey: adminFlavorNamesQueryKey });
      }
      setIsSaving(false);
      setErrors(outcome?.errors ?? []);
      setSaveError(outcome?.message ?? null);
      return;
    }

    const result = await saveAdminRecipe(supabase, values);

    if (result.error) {
      setIsSaving(false);
      if (result.error.reason === "validation") {
        setErrors(result.error.errors);
      } else if (result.error.reason === "notes_failed") {
        // The recipe exists now: a retry updates it instead of creating another.
        setErrors([]);
        setSavedRecipeId(result.error.id);
        setSaveError(t("notesSaveFailed", { message: result.error.message }));
      } else if (result.error.reason === "pairings_failed") {
        // Same retry rule: the recipe and notes saved, only the pairings did not.
        setErrors([]);
        setSavedRecipeId(result.error.id);
        setSaveError(t("pairingsSaveFailed", { message: result.error.message }));
      } else {
        setSaveError(result.error.message);
      }
      return;
    }

    setErrors([]);
    setSavedRecipeId(result.data.id);
    void queryClient.invalidateQueries({ queryKey: adminFlavorNamesQueryKey });

    // The storage path needs the recipe id, so the image goes up only after
    // the details save (spec 0041).
    const imageError = await saveImage(result.data.id);
    setIsSaving(false);

    if (imageError) {
      setSaveError(t("imageSaveFailed", { message: imageError }));
      return;
    }

    router.push("/admin/recipes");
  }

  /** Applies the image change to a saved recipe; returns an error message or null. */
  async function saveImage(recipeId: string): Promise<string | null> {
    if (imageChange.kind === "keep") return null;

    let heroUrl: string | null = null;

    if (imageChange.kind === "replace") {
      const upload = await uploadRecipeImage(supabase, recipeId, imageChange.image);

      if (upload.error) {
        return upload.error.reason === "request_failed"
          ? upload.error.message
          : uploadErrorMessage(t, upload.error.reason);
      }

      heroUrl = upload.data.heroUrl;
    }

    const set = await setRecipeImage(supabase, recipeId, heroUrl);

    if (set.error) {
      return set.error.reason === "request_failed"
        ? set.error.message
        : setErrorMessage(t, set.error.reason);
    }

    setImageChange({ kind: "keep" });
    return null;
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-four">
      <Input
        label={t("name")}
        value={name}
        onChange={(event) => setName(event.target.value)}
        error={errorFor(t, errors, "name")}
        maxLength={200}
        required
      />

      <div className="flex flex-col gap-one">
        <label htmlFor="instructions" className="text-label font-medium text-text">
          {t("instructions")}
        </label>
        <textarea
          id="instructions"
          value={instructions}
          onChange={(event) => setInstructions(event.target.value)}
          maxLength={10000}
          rows={8}
          required
          className={`rounded-small border bg-surface-control px-three py-two text-body text-text placeholder:text-text-muted ${
            errorFor(t, errors, "instructions") ? "border-danger" : "border-border"
          }`}
        />
        {errorFor(t, errors, "instructions") && (
          <span role="alert" className="text-body-small text-danger">
            {errorFor(t, errors, "instructions")}
          </span>
        )}
      </div>

      {!onSubmitValues && (
        <RecipeImageField
          currentUrl={existingRecipe?.imageUrl ?? null}
          change={imageChange}
          onChange={setImageChange}
          disabled={isSaving}
        />
      )}

      <Input
        label={t("glass")}
        value={glass}
        onChange={(event) => setGlass(event.target.value)}
        list={glassListId}
        autoComplete="off"
      />
      <datalist id={glassListId}>
        {glassNames.map((glassName) => (
          <option key={glassName} value={glassName} />
        ))}
      </datalist>

      <div className="flex flex-col gap-one">
        <label htmlFor="alcoholicStatus" className="text-label font-medium text-text">
          {t("alcoholicStatus")}
        </label>
        <select
          id="alcoholicStatus"
          value={alcoholicStatus}
          onChange={(event) => setAlcoholicStatus(event.target.value as AdminAlcoholicStatus)}
          className={`rounded-small border bg-surface-control px-three py-two text-body text-text ${
            errorFor(t, errors, "alcoholicStatus") ? "border-danger" : "border-border"
          }`}
        >
          {ALCOHOLIC_STATUS_CHOICES.map((status) => (
            <option key={status} value={status}>
              {tStatus(alcoholicStatusKey(status))}
            </option>
          ))}
        </select>
        {errorFor(t, errors, "alcoholicStatus") && (
          <span role="alert" className="text-body-small text-danger">
            {errorFor(t, errors, "alcoholicStatus")}
          </span>
        )}
      </div>

      <Input
        label={t("region")}
        value={region}
        onChange={(event) => setRegion(event.target.value)}
      />

      <div className="flex flex-col gap-one">
        {/* Input links only its error by default; this keeps the hint linked too. */}
        <Input
          id="fame-score"
          label={t("fameScore")}
          value={fameScore}
          onChange={(event) => setFameScore(event.target.value)}
          error={errorFor(t, errors, "fameScore")}
          inputMode="numeric"
          autoComplete="off"
          aria-describedby={
            errorFor(t, errors, "fameScore")
              ? "fame-score-error fame-score-hint"
              : "fame-score-hint"
          }
        />
        <Text id="fame-score-hint" variant="bodySmall" muted>
          {t("fameScoreHint")}
        </Text>
      </div>

      <div className="flex flex-col gap-one">
        <label htmlFor="method" className="text-label font-medium text-text">
          {t("method")}
        </label>
        <select
          id="method"
          value={method ?? ""}
          onChange={(event) =>
            setMethod(isAdminMethodPick(event.target.value) ? event.target.value : null)
          }
          aria-describedby="method-hint"
          aria-invalid={errorFor(t, errors, "method") ? true : undefined}
          className={`rounded-small border bg-surface-control px-three py-two text-body text-text ${
            errorFor(t, errors, "method") ? "border-danger" : "border-border"
          }`}
        >
          <option value="" disabled>
            {t("methodPlaceholder")}
          </option>
          {RECIPE_METHODS.map((value) => (
            <option key={value} value={value}>
              {tMethods(value)}
            </option>
          ))}
          <option value={ADMIN_NO_METHOD}>{t("methodNone")}</option>
        </select>
        <Text id="method-hint" variant="bodySmall" muted>
          {t("methodHint")}
        </Text>
        {errorFor(t, errors, "method") && (
          <span role="alert" className="text-body-small text-danger">
            {errorFor(t, errors, "method")}
          </span>
        )}
      </div>

      <div className="flex flex-col gap-one">
        {EXTRA_TOOLS.map((tool) => (
          <label key={tool} className="flex items-center gap-two text-body text-text">
            <input
              type="checkbox"
              aria-describedby="extra-tools-hint"
              checked={extraTools.includes(tool)}
              onChange={(event) =>
                setExtraTools((current) =>
                  EXTRA_TOOLS.filter((value) =>
                    value === tool ? event.target.checked : current.includes(value),
                  ),
                )
              }
            />
            {tool === "strainer" ? t("needsStrainer") : t("needsMuddler")}
          </label>
        ))}
        <Text id="extra-tools-hint" variant="bodySmall" muted>
          {t("extraToolsHint")}
        </Text>
      </div>

      <div className="flex flex-col gap-two">
        <Text variant="label">{t("ingredients")}</Text>
        <Text variant="bodySmall" muted>
          {t("ingredientsPasteHint")}
        </Text>
        {errorFor(t, errors, "ingredients") && (
          <span role="alert" className="text-body-small text-danger">
            {errorFor(t, errors, "ingredients")}
          </span>
        )}
        {ingredients.map((ingredient, index) => (
          <div key={index} className="flex gap-two">
            <Input
              label={t("ingredientName")}
              value={ingredient.name}
              list={ingredientListId}
              autoComplete="off"
              onFocus={() => setActiveIngredientIndex(index)}
              onPaste={(event) => handleIngredientPaste(index, event)}
              onChange={(event) => {
                const next = [...ingredients];
                next[index] = { ...next[index], name: event.target.value };
                setIngredients(next);
              }}
              className="flex-1"
            />
            <Input
              label={t("measure")}
              value={ingredient.measure ?? ""}
              onPaste={(event) => handleIngredientPaste(index, event)}
              onChange={(event) => {
                const next = [...ingredients];
                next[index] = { ...next[index], measure: event.target.value };
                setIngredients(next);
              }}
              className="flex-1"
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => setIngredients(ingredients.filter((_, i) => i !== index))}
              disabled={ingredients.length === 1}
            >
              {tCommon("remove")}
            </Button>
          </div>
        ))}
        <datalist id={ingredientListId}>
          {ingredientSuggestions.map((suggestion) => (
            <option key={suggestion.id} value={suggestion.name} />
          ))}
        </datalist>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setIngredients([...ingredients, { name: "", measure: "" }])}
          className="self-start"
        >
          {t("addIngredient")}
        </Button>
      </div>

      <div className="flex flex-col gap-two">
        <Text variant="label">{t("flavorProfile")}</Text>
        <Text variant="bodySmall" muted>
          {t("flavorProfileHint")}
        </Text>
        <Text variant="bodySmall" muted>
          {t("flavorCountsAsHint")}
        </Text>
        {flavorProfile.map((flavor, index) => {
          const key = normalizeTagName(flavor.name);
          // Spec 0081 AC-20: only once the names list has loaded, and only
          // for a typed name. An existing taste tag shows its axis read only;
          // a new name gets the optional Counts as picker.
          const isKnown = knownFlavors !== null && key.length > 0 && knownFlavors.has(key);
          const isNew = knownFlavors !== null && key.length > 0 && !knownFlavors.has(key);
          const knownAxis = isKnown ? (knownFlavors.get(key) ?? null) : null;

          return (
            <div key={index} className="flex flex-wrap gap-two">
              <Input
                label={t("flavorName")}
                value={flavor.name}
                list={flavorListId}
                onPaste={(event) =>
                  handleNameListPaste(
                    flavorProfile,
                    setFlavorProfile,
                    (flavorName) => ({ name: flavorName, axis: null }),
                    index,
                    event,
                  )
                }
                autoComplete="off"
                onChange={(event) => {
                  // Editing the name keeps the row's axis pick.
                  const next = [...flavorProfile];
                  next[index] = { ...next[index], name: event.target.value };
                  setFlavorProfile(next);
                }}
                className="flex-1"
              />
              {isNew && (
                <div className="flex flex-col gap-one">
                  <label
                    htmlFor={`${flavorListId}-axis-${index}`}
                    className="text-label font-medium text-text"
                  >
                    {t("flavorCountsAs")}
                  </label>
                  <select
                    id={`${flavorListId}-axis-${index}`}
                    value={flavor.axis ?? ""}
                    aria-label={t("flavorCountsAsFor", { flavor: flavor.name.trim() })}
                    onChange={(event) => {
                      const value = event.target.value;
                      const next = [...flavorProfile];
                      next[index] = {
                        ...next[index],
                        axis: value === "" ? null : (value as TasteAxis),
                      };
                      setFlavorProfile(next);
                    }}
                    className="rounded-small border border-border bg-surface-control px-three py-two text-body text-text"
                  >
                    <option value="">{t("flavorCountsAsNone")}</option>
                    {TASTE_AXES.map((axis) => (
                      <option key={axis} value={axis}>
                        {tTaste(`taste.${axis}.name`)}
                      </option>
                    ))}
                  </select>
                </div>
              )}
              {isKnown && (
                <Text variant="bodySmall" muted className="self-center">
                  {t("flavorCountsAsExisting", {
                    taste: knownAxis ? tTaste(`taste.${knownAxis}.name`) : t("flavorCountsAsNone"),
                  })}
                </Text>
              )}
              <Button
                type="button"
                variant="secondary"
                onClick={() => setFlavorProfile(flavorProfile.filter((_, i) => i !== index))}
              >
                {tCommon("remove")}
              </Button>
            </div>
          );
        })}
        <datalist id={flavorListId}>
          {(flavorNames ?? []).map((flavorName) => (
            <option key={flavorName.name} value={flavorName.name} />
          ))}
        </datalist>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setFlavorProfile([...flavorProfile, { name: "", axis: null }])}
          className="self-start"
        >
          {t("addFlavor")}
        </Button>
      </div>

      <div className="flex flex-col gap-two">
        <Text variant="label">{t("tags")}</Text>
        <Text variant="bodySmall" muted>
          {t("namesPasteHint")}
        </Text>
        {tags.map((tag, index) => (
          <div key={index} className="flex gap-two">
            <Input
              label={t("tagName")}
              value={tag.name}
              list={tagListId}
              onPaste={(event) =>
                handleNameListPaste(tags, setTags, (tagName) => ({ name: tagName }), index, event)
              }
              autoComplete="off"
              onChange={(event) => {
                const next = [...tags];
                next[index] = { name: event.target.value };
                setTags(next);
              }}
              className="flex-1"
            />
            <Button
              type="button"
              variant="secondary"
              onClick={() => setTags(tags.filter((_, i) => i !== index))}
            >
              {tCommon("remove")}
            </Button>
          </div>
        ))}
        <datalist id={tagListId}>
          {tagNames.map((tagName) => (
            <option key={tagName} value={tagName} />
          ))}
        </datalist>
        <Button
          type="button"
          variant="secondary"
          onClick={() => setTags([...tags, { name: "" }])}
          className="self-start"
        >
          {t("addTag")}
        </Button>
      </div>

      <fieldset className="flex flex-col gap-three">
        <legend className="contents">
          <Text variant="label">{t("notesHeading")}</Text>
        </legend>
        <Text variant="bodySmall" muted>
          {t("notesHint")}
        </Text>

        <div className="flex flex-col gap-one">
          <label htmlFor="drinkStyle" className="text-label font-medium text-text">
            {t("drinkStyle")}
          </label>
          <select
            id="drinkStyle"
            value={drinkStyle ?? ""}
            onChange={(event) =>
              setDrinkStyle(event.target.value ? (event.target.value as DrinkStyle) : null)
            }
            className={`rounded-small border bg-surface-control px-three py-two text-body text-text ${
              errorFor(t, errors, "drinkStyle") ? "border-danger" : "border-border"
            }`}
          >
            <option value="">{t("drinkStyleNone")}</option>
            {DRINK_STYLES.map((style) => (
              <option key={style} value={style}>
                {tRecipe(`drinkStyles.${style}`)}
              </option>
            ))}
          </select>
          {errorFor(t, errors, "drinkStyle") && (
            <span role="alert" className="text-body-small text-danger">
              {errorFor(t, errors, "drinkStyle")}
            </span>
          )}
        </div>

        <NoteField
          id="drinkStyleNote"
          label={t("drinkStyleNote")}
          value={drinkStyleNote}
          onChange={setDrinkStyleNote}
          error={errorFor(t, errors, "drinkStyleNote")}
        />
        <NoteField
          id="bartenderTip"
          label={t("bartenderTip")}
          value={bartenderTip}
          onChange={setBartenderTip}
          error={errorFor(t, errors, "bartenderTip")}
        />
        <NoteField
          id="presentationTip"
          label={t("presentationTip")}
          value={presentationTip}
          onChange={setPresentationTip}
          error={errorFor(t, errors, "presentationTip")}
        />

        {existingRecipe && existingRecipe.unreviewedAllergenCount > 0 ? (
          <Text variant="bodySmall" muted>
            {t("unreviewedAllergens", { count: existingRecipe.unreviewedAllergenCount })}{" "}
            <Link href="/admin/ingredients" className="underline underline-offset-4">
              {t("reviewAllergensLink")}
            </Link>
          </Text>
        ) : null}
      </fieldset>

      {showFoodPairings && (
        <fieldset className="flex flex-col gap-two">
          <legend className="contents">
            <Text variant="label">{t("foodPairings")}</Text>
          </legend>
          {foodPairings.map((slot, index) => {
            const id = `foodPairing${index + 1}`;
            const pickedElsewhere = new Set(
              foodPairings.filter((other, otherIndex) => other !== null && otherIndex !== index),
            );
            return (
              <div key={id} className="flex flex-col gap-one">
                <label htmlFor={id} className="text-label font-medium text-text">
                  {t("foodPairingSlot", { position: index + 1 })}
                </label>
                <select
                  id={id}
                  value={slot ?? ""}
                  // While the list loads or fails the slots stay as loaded, so
                  // nothing is sent for them (spec 0085 AC-9).
                  disabled={!pairingFoods}
                  onChange={(event) =>
                    setFoodPairings(
                      foodPairings.map((current, i) =>
                        i === index ? event.target.value || null : current,
                      ),
                    )
                  }
                  className={`rounded-small border bg-surface px-three py-two text-body text-text disabled:opacity-60 ${
                    errorFor(t, errors, "foodPairings") ? "border-danger" : "border-border"
                  }`}
                >
                  <option value="">{t("foodPairingNone")}</option>
                  {FOOD_GROUPS.map((group) => (
                    <optgroup key={group} label={FOOD_GROUP_LABELS[group]}>
                      {(pairingFoods ?? [])
                        .filter((food) => food.foodGroup === group)
                        .map((food) => (
                          <option
                            key={food.id}
                            value={food.id}
                            disabled={pickedElsewhere.has(food.id)}
                          >
                            {food.name}
                          </option>
                        ))}
                    </optgroup>
                  ))}
                </select>
              </div>
            );
          })}
          {errorFor(t, errors, "foodPairings") && (
            <span role="alert" className="text-body-small text-danger">
              {errorFor(t, errors, "foodPairings")}
            </span>
          )}
        </fieldset>
      )}

      {existingRecipe &&
        NON_DEFAULT_LOCALES.map((locale) => (
          <TranslationNotesSection
            key={locale}
            recipeId={existingRecipe.id}
            locale={locale}
            notes={existingRecipe.translationNotes[locale]}
          />
        ))}

      {saveError && (
        <Text variant="bodySmall" className="text-danger">
          {saveError}
        </Text>
      )}

      <Button type="submit" disabled={isSaving}>
        {isSaving ? (submittingLabel ?? t("saving")) : (submitLabel ?? t("saveRecipe"))}
      </Button>
    </form>
  );
}
