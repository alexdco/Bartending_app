"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import {
  ADMIN_INGREDIENTS_PAGE_SIZE,
  ALLERGENS,
  PRICE_TIERS,
  SYRUP_KIND_LIST,
  isPriceTier,
  isSyrupKind,
  canSaveSelection,
  parseAbvInput,
  selectionFromAllergens,
  showsPriceTierSelect,
  strengthFieldKind,
  toggleAllergen,
  toggleNone,
  type AdminIngredient,
  type PriceTier,
  type SyrupKind,
  type VolumeRole,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { EmptyState } from "@/components/empty-state";
import { Input } from "@/components/input";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import {
  useAdminIngredients,
  useSetIngredientAllergens,
  useSetIngredientPriceTier,
  useSetIngredientStrength,
  useSetIngredientSyrupKind,
} from "./use-admin-ingredients";

/**
 * Ingredient allergen editor (spec 0043 AC-11): search, "not reviewed" filter,
 * pages of 50. Each row also carries the Strength field (spec 0078 AC-11),
 * the Syrup kind select (spec 0082 AC-12), and, on non staple alcoholic rows,
 * the Price tier select (spec 0106 AC-13).
 */
export function AdminIngredientList() {
  const t = useTranslations("admin");
  const [query, setQuery] = useState("");
  const [notReviewedOnly, setNotReviewedOnly] = useState(false);
  // Spec 0106 AC-13: local state like "not reviewed", not a URL param.
  const [priceTierUnsetOnly, setPriceTierUnsetOnly] = useState(false);
  const [page, setPage] = useState(0);
  const { data, error, isPending, isPlaceholderData } = useAdminIngredients(
    query,
    notReviewedOnly,
    page,
    priceTierUnsetOnly,
  );

  const total = data?.total ?? 0;
  const pages = Math.max(1, Math.ceil(total / ADMIN_INGREDIENTS_PAGE_SIZE));

  return (
    <div className="flex flex-col gap-four">
      <div className="flex flex-wrap items-end gap-four">
        <Input
          label={t("searchIngredients")}
          placeholder={t("searchByName")}
          value={query}
          onChange={(event) => {
            setQuery(event.target.value);
            setPage(0);
          }}
          className="max-w-sm"
        />
        <label className="flex items-center gap-two py-two text-label text-text">
          <input
            type="checkbox"
            checked={notReviewedOnly}
            onChange={(event) => {
              setNotReviewedOnly(event.target.checked);
              setPage(0);
            }}
          />
          {t("notReviewedOnly")}
        </label>
        <label className="flex items-center gap-two py-two text-label text-text">
          <input
            type="checkbox"
            checked={priceTierUnsetOnly}
            onChange={(event) => {
              setPriceTierUnsetOnly(event.target.checked);
              setPage(0);
            }}
          />
          {t("priceTierUnsetOnly")}
        </label>
      </div>

      {error ? (
        <Text variant="bodySmall" muted>
          {t("loadIngredientsFailed")}
        </Text>
      ) : isPending ? (
        <div className="flex justify-center py-four">
          <Spinner label={t("loadingIngredients")} />
        </div>
      ) : data.ingredients.length === 0 ? (
        <EmptyState title={t("noIngredients")} />
      ) : (
        <div className="flex flex-col gap-three">
          <Text variant="bodySmall" muted>
            {t("ingredientCount", { count: total })}
          </Text>
          <ul className={`flex flex-col gap-three ${isPlaceholderData ? "opacity-60" : ""}`}>
            {data.ingredients.map((ingredient) => (
              // Keyed by the stored values too, so fresh data (a new category
              // included) resets the row's state and its Strength field. The
              // price tier is left out: its save refetches the list, and a new
              // key would remount the row and wipe "Saved" (spec 0106 AC-13).
              <li
                key={[
                  ingredient.id,
                  ingredient.allergens?.join(",") ?? "null",
                  ingredient.category ?? "null",
                  ingredient.abv ?? "null",
                  ingredient.volumeRole ?? "null",
                  ingredient.syrupKind ?? "null",
                  String(ingredient.isStaple),
                ].join(":")}
                className="flex flex-col gap-three rounded-medium border border-border p-three"
              >
                <AdminIngredientRow ingredient={ingredient} />
                <AdminIngredientStrength ingredient={ingredient} />
                <AdminIngredientSyrupKind ingredient={ingredient} />
                {showsPriceTierSelect(ingredient) && (
                  <AdminIngredientPriceTier ingredient={ingredient} />
                )}
              </li>
            ))}
          </ul>
          <div className="flex items-center justify-center gap-three">
            <Button
              variant="secondary"
              onClick={() => setPage((current) => current - 1)}
              disabled={page === 0}
            >
              {t("previousPage")}
            </Button>
            <Text variant="bodySmall" muted>
              {t("pageOf", { page: page + 1, pages })}
            </Text>
            <Button
              variant="secondary"
              onClick={() => setPage((current) => current + 1)}
              disabled={page + 1 >= pages}
            >
              {t("nextPage")}
            </Button>
          </div>
        </div>
      )}
    </div>
  );
}

function AdminIngredientRow({ ingredient }: { ingredient: AdminIngredient }) {
  const t = useTranslations("admin");
  const tRecipe = useTranslations("recipe");
  const [selection, setSelection] = useState(() => selectionFromAllergens(ingredient.allergens));
  const [isDirty, setIsDirty] = useState(false);
  const save = useSetIngredientAllergens(ingredient.id);

  const result = save.data;
  const status = save.isPending
    ? t("savingAllergens")
    : result?.error
      ? t("saveAllergensFailed", { message: result.error.message })
      : result && !isDirty
        ? t("savedAllergens")
        : null;

  function update(next: typeof selection) {
    setSelection(next);
    setIsDirty(true);
  }

  return (
    <fieldset className="flex flex-col gap-two">
      <legend className="sr-only">{t("allergensFor", { name: ingredient.name })}</legend>
      <div className="flex items-center gap-two">
        <Text variant="label">{ingredient.name}</Text>
        {ingredient.allergens === null && !result?.data ? (
          <span className="rounded-small bg-surface-selected px-two py-0.5 text-body-small text-text-muted">
            {t("notReviewed")}
          </span>
        ) : null}
      </div>
      <div className="flex flex-wrap gap-x-four gap-y-two">
        <label className="flex items-center gap-one text-body-small text-text">
          <input
            type="checkbox"
            checked={selection.none}
            onChange={() => update(toggleNone(selection))}
          />
          {t("allergensNone")}
        </label>
        {ALLERGENS.map((allergen) => (
          <label key={allergen} className="flex items-center gap-one text-body-small text-text">
            <input
              type="checkbox"
              checked={selection.allergens.includes(allergen)}
              onChange={() => update(toggleAllergen(selection, allergen))}
            />
            {tRecipe(`allergenLabels.${allergen}`)}
          </label>
        ))}
      </div>
      <div className="flex items-center gap-three">
        <Button
          variant="secondary"
          disabled={!canSaveSelection(selection) || save.isPending}
          onClick={() => {
            setIsDirty(false);
            save.mutate(selection);
          }}
        >
          {t("saveAllergens")}
        </Button>
        {status ? (
          <Text
            variant="bodySmall"
            role="status"
            className={result?.error ? "text-danger" : ""}
            muted={!result?.error}
          >
            {status}
          </Text>
        ) : null}
      </div>
    </fieldset>
  );
}

/**
 * The Strength field (spec 0078 AC-11): an ABV box for alcoholic categories,
 * Liquid or Garnish for the others, disabled until the ingredient has a
 * category. Which one shows comes from the row's live category.
 */
function AdminIngredientStrength({ ingredient }: { ingredient: AdminIngredient }) {
  const t = useTranslations("admin");
  const kind = strengthFieldKind(ingredient.category);
  const [abvText, setAbvText] = useState(() =>
    ingredient.abv === null ? "" : String(ingredient.abv),
  );
  const [role, setRole] = useState<VolumeRole | null>(ingredient.volumeRole);
  const [isDirty, setIsDirty] = useState(false);
  const save = useSetIngredientStrength(ingredient.id);

  const parsedAbv = parseAbvInput(abvText);
  const canSave =
    !save.isPending &&
    (kind === "abv" ? parsedAbv.ok : kind === "volumeRole" ? role !== null : false);

  const result = save.data;
  const status = save.isPending
    ? t("savingAllergens")
    : result && !result.ok
      ? t(`strengthSaveFailed.${result.reason}`)
      : result && !isDirty
        ? t("savedAllergens")
        : null;

  function submit() {
    if (kind === "abv" && parsedAbv.ok) {
      setIsDirty(false);
      save.mutate({ abv: parsedAbv.abv });
    } else if (kind === "volumeRole" && role !== null) {
      setIsDirty(false);
      save.mutate({ volumeRole: role });
    }
  }

  return (
    <fieldset className="flex flex-col gap-two border-t border-border pt-three">
      <legend className="sr-only">{t("strengthFor", { name: ingredient.name })}</legend>
      <Text variant="label" aria-hidden="true">
        {t("strength")}
      </Text>
      {kind === "unclassified" ? (
        <Text variant="bodySmall" muted>
          {t("strengthClassifyFirst")}
        </Text>
      ) : kind === "abv" ? (
        <Input
          label={t("strengthAbv")}
          inputMode="decimal"
          value={abvText}
          error={parsedAbv.ok ? undefined : t("strengthAbvError")}
          onChange={(event) => {
            setAbvText(event.target.value);
            setIsDirty(true);
          }}
          className="max-w-sm"
        />
      ) : (
        <div className="flex flex-wrap gap-x-four gap-y-two">
          {(["liquid", "garnish"] as const).map((option) => (
            <label key={option} className="flex items-center gap-one text-body-small text-text">
              <input
                type="radio"
                name={`volume-role-${ingredient.id}`}
                checked={role === option}
                onChange={() => {
                  setRole(option);
                  setIsDirty(true);
                }}
              />
              {t(option === "liquid" ? "strengthLiquid" : "strengthGarnish")}
            </label>
          ))}
        </div>
      )}
      <div className="flex items-center gap-three">
        <Button variant="secondary" disabled={!canSave} onClick={submit}>
          {t("saveStrength")}
        </Button>
        {status ? (
          <Text
            variant="bodySmall"
            role="status"
            className={result && !result.ok ? "text-danger" : ""}
            muted={!(result && !result.ok)}
          >
            {status}
          </Text>
        ) : null}
      </div>
    </fieldset>
  );
}

/**
 * The Syrup kind select (spec 0082 AC-12): None or one of the trackable kinds.
 * Clearing a kind keeps users' stored batches; they return if it is set again
 * (AC-18).
 */
function AdminIngredientSyrupKind({ ingredient }: { ingredient: AdminIngredient }) {
  const t = useTranslations("admin");
  const tKind = useTranslations("homemadeSyrup.kind");
  const selectId = useId();
  const [kind, setKind] = useState<SyrupKind | null>(ingredient.syrupKind);
  const [isDirty, setIsDirty] = useState(false);
  const save = useSetIngredientSyrupKind(ingredient.id);

  const result = save.data;
  const failed = save.isError || (result !== undefined && !result.ok);
  const status = save.isPending
    ? t("savingAllergens")
    : save.isError
      ? t("syrupKindSaveFailed.unknown")
      : result && !result.ok
        ? t(`syrupKindSaveFailed.${result.error}`)
        : result && !isDirty
          ? t("savedAllergens")
          : null;

  return (
    <div className="flex flex-col gap-two border-t border-border pt-three">
      <label htmlFor={selectId} className="text-label font-medium text-text">
        <span aria-hidden="true">{t("syrupKind")}</span>
        <span className="sr-only">{t("syrupKindFor", { name: ingredient.name })}</span>
      </label>
      <div className="flex flex-wrap items-center gap-three">
        <select
          id={selectId}
          value={kind ?? ""}
          onChange={(event) => {
            setKind(isSyrupKind(event.target.value) ? event.target.value : null);
            setIsDirty(true);
          }}
          className="rounded-small border border-border bg-surface-control px-three py-two text-body text-text"
        >
          <option value="">{t("syrupKindNone")}</option>
          {SYRUP_KIND_LIST.map((option) => (
            <option key={option} value={option}>
              {tKind(option)}
            </option>
          ))}
        </select>
        <Button
          variant="secondary"
          disabled={save.isPending || !isDirty}
          onClick={() => {
            setIsDirty(false);
            save.mutate(kind);
          }}
        >
          {t("saveSyrupKind")}
        </Button>
        {status ? (
          <Text
            variant="bodySmall"
            role="status"
            className={failed ? "text-danger" : ""}
            muted={!failed}
          >
            {status}
          </Text>
        ) : null}
      </div>
    </div>
  );
}

/** Spec 0106 AC-7 tier words, shared with the starter kit page. */
const TIER_LABEL_KEYS = {
  budget: "tierBudget",
  mid: "tierMid",
  premium: "tierPremium",
} as const satisfies Record<PriceTier, string>;

/**
 * The Price tier select (spec 0106 AC-13): Budget, Mid range, Premium, or Not
 * set (null). Saves on change; a success refetches the list, a failure puts
 * the select back to its previous value and shows the reason inline.
 */
function AdminIngredientPriceTier({ ingredient }: { ingredient: AdminIngredient }) {
  const t = useTranslations("admin");
  const tKit = useTranslations("starterKit");
  const selectId = useId();
  const [tier, setTier] = useState<PriceTier | null>(ingredient.priceTier);
  const save = useSetIngredientPriceTier(ingredient.id);

  const result = save.data;
  const failed = result !== undefined && !result.ok;
  const status = save.isPending
    ? t("savingAllergens")
    : result && !result.ok
      ? t(`strengthSaveFailed.${result.reason}`)
      : result
        ? t("savedAllergens")
        : null;

  function change(next: PriceTier | null) {
    const previous = tier;
    setTier(next);
    save.mutate(next, {
      onSuccess: (outcome) => {
        if (!outcome.ok) {
          setTier(previous);
        }
      },
    });
  }

  return (
    <div className="flex flex-col gap-two border-t border-border pt-three">
      <label htmlFor={selectId} className="text-label font-medium text-text">
        <span aria-hidden="true">{t("priceTier")}</span>
        <span className="sr-only">{t("priceTierFor", { name: ingredient.name })}</span>
      </label>
      <div className="flex flex-wrap items-center gap-three">
        <select
          id={selectId}
          value={tier ?? ""}
          disabled={save.isPending}
          onChange={(event) => change(isPriceTier(event.target.value) ? event.target.value : null)}
          className="rounded-small border border-border bg-surface-control px-three py-two text-body text-text"
        >
          {PRICE_TIERS.map((option) => (
            <option key={option} value={option}>
              {tKit(TIER_LABEL_KEYS[option])}
            </option>
          ))}
          <option value="">{t("priceTierNotSet")}</option>
        </select>
        {status ? (
          <Text
            variant="bodySmall"
            role="status"
            className={failed ? "text-danger" : ""}
            muted={!failed}
          >
            {status}
          </Text>
        ) : null}
      </div>
    </div>
  );
}
