"use client";

import { useId, useMemo, useReducer, useRef, useState, type KeyboardEvent } from "react";
import { useFormatter, useTranslations } from "next-intl";
import {
  SUBSTITUTE_RATIO_PRESETS,
  SUBSTITUTE_RULES,
  addedAllergens,
  isAlcoholicCategory,
  placeSubstitute,
  sectionSubstitutes,
  substituteCandidateBlock,
  validateSubstituteList,
  type AdminSubstituteIngredient,
  type AdminSubstituteSwap,
  type Allergen,
  type CandidateBlock,
  type DoesntFitReason,
  type SubstituteCandidate,
  type SubstituteListProblem,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { Spinner } from "@/components/spinner";
import { Text } from "@/components/text";
import { Link } from "@/i18n/navigation";
import { useLeaveGuard } from "./leave-guard";
import {
  useAdminSubstituteDetail,
  useClearAdminSubstitutesReview,
  useSaveAdminSubstitutes,
  useSubstituteCandidates,
} from "./use-admin-substitutes";

// Spec 0087 AC-3 to AC-7, AC-12, AC-13: one ingredient's swap editor.

/** One swap row as edited on screen. */
interface EditorRow {
  readonly substituteIngredientId: string;
  readonly name: string;
  readonly category: string | null;
  readonly allergens: readonly Allergen[] | null;
  readonly ratio: number;
  /** The stored ratio, kept as the "Custom" option when it is not a preset. Null for a new row. */
  readonly loadedRatio: number | null;
  /** The note field text. */
  readonly note: string;
  /** The stored note; null for a new row or a row with no note. */
  readonly loadedNote: string | null;
  readonly currentTranslationCount: number;
}

type Section = "bar" | "na";

interface EditorState {
  readonly bar: readonly EditorRow[];
  readonly na: readonly EditorRow[];
  readonly doesntFit: readonly { readonly row: EditorRow; readonly reason: DoesntFitReason }[];
  readonly dirty: boolean;
}

type EditorAction =
  | {
      readonly type: "ratio";
      readonly section: Section;
      readonly index: number;
      readonly ratio: number;
    }
  | {
      readonly type: "note";
      readonly section: Section;
      readonly index: number;
      readonly note: string;
    }
  | {
      readonly type: "move";
      readonly section: Section;
      readonly index: number;
      readonly by: -1 | 1;
    }
  | { readonly type: "remove"; readonly section: Section; readonly index: number }
  | { readonly type: "removeDoesntFit"; readonly index: number }
  | { readonly type: "add"; readonly section: Section; readonly row: EditorRow };

const toRow = (swap: AdminSubstituteSwap): EditorRow => ({
  substituteIngredientId: swap.substituteIngredientId,
  name: swap.name,
  category: swap.category,
  allergens: swap.allergens,
  ratio: swap.ratio,
  loadedRatio: swap.ratio,
  note: swap.note ?? "",
  loadedNote: swap.note,
  currentTranslationCount: swap.currentTranslationCount,
});

function initialState(
  ingredient: AdminSubstituteIngredient,
  swaps: readonly AdminSubstituteSwap[],
): EditorState {
  const sections = sectionSubstitutes(ingredient.category, swaps);
  return {
    bar: sections.bar.map(toRow),
    na: sections.na.map(toRow),
    doesntFit: sections.doesntFit.map(({ item, reason }) => ({ row: toRow(item), reason })),
    // A row that moved section must be renumbered by the next save (AC-13).
    dirty: sections.moved,
  };
}

const updateAt = <T,>(list: readonly T[], index: number, update: (item: T) => T): readonly T[] =>
  list.map((item, i) => (i === index ? update(item) : item));

const moveItem = <T,>(list: readonly T[], index: number, by: -1 | 1): readonly T[] => {
  const target = index + by;
  if (target < 0 || target >= list.length) return list;
  return list.map((item, i) =>
    i === index ? (list[target] as T) : i === target ? (list[index] as T) : item,
  );
};

function editorReducer(state: EditorState, action: EditorAction): EditorState {
  switch (action.type) {
    case "ratio":
      return {
        ...state,
        [action.section]: updateAt(state[action.section], action.index, (row) => ({
          ...row,
          ratio: action.ratio,
        })),
        dirty: true,
      };
    case "note":
      return {
        ...state,
        [action.section]: updateAt(state[action.section], action.index, (row) => ({
          ...row,
          note: action.note,
        })),
        dirty: true,
      };
    case "move":
      return {
        ...state,
        [action.section]: moveItem(state[action.section], action.index, action.by),
        dirty: true,
      };
    case "remove":
      return {
        ...state,
        [action.section]: state[action.section].filter((_, i) => i !== action.index),
        dirty: true,
      };
    case "removeDoesntFit":
      return {
        ...state,
        doesntFit: state.doesntFit.filter((_, i) => i !== action.index),
        dirty: true,
      };
    case "add":
      return { ...state, [action.section]: [...state[action.section], action.row], dirty: true };
  }
}

const REASON_KEYS = {
  alcoholic: "swapReasonAlcoholic",
  category_not_set: "swapReasonCategoryNotSet",
  bar_full: "swapReasonBarFull",
  na_full: "swapReasonNaFull",
  full: "swapReasonFull",
} as const satisfies Record<CandidateBlock, string>;

const PROBLEM_KEYS = {
  self: "swapProblemSelf",
  duplicate: "swapProblemDuplicate",
  category_not_set: "swapReasonCategoryNotSet",
  alcoholic_for_non_alcoholic: "swapReasonAlcoholic",
  bar_full: "swapReasonBarFull",
  na_full: "swapReasonNaFull",
  full: "swapReasonFull",
  ratio_range: "swapProblemRatio",
  note_length: "swapProblemNote",
} as const satisfies Record<SubstituteListProblem, string>;

/** Loads the ingredient and remounts the form whenever fresh data arrives. */
export function AdminSubstituteEditor({ ingredientId }: { ingredientId: string }) {
  const t = useTranslations("admin");
  const { data, error, isPending, dataUpdatedAt } = useAdminSubstituteDetail(ingredientId);
  // Owned here, not by the form: a successful save reloads the detail, which
  // remounts the form with the fresh rows (AC-6).
  const save = useSaveAdminSubstitutes(ingredientId);

  if (isPending) {
    return (
      <div className="flex justify-center py-six">
        <Spinner label={t("swapLoading")} />
      </div>
    );
  }

  if (error || (data && !data.ok && data.reason === "error")) {
    return <EditorMessage message={t("swapLoadFailed")} backLabel={t("swapBackToList")} />;
  }

  if (!data.ok) {
    return <EditorMessage message={t("swapNotFound")} backLabel={t("swapBackToList")} />;
  }

  return (
    <SubstituteEditorForm
      key={dataUpdatedAt}
      ingredient={data.ingredient}
      swaps={data.swaps}
      translationLocaleCount={data.translationLocaleCount}
      save={save}
    />
  );
}

function EditorMessage({ message, backLabel }: { message: string; backLabel: string }) {
  return (
    <div className="flex flex-col items-start gap-three rounded-large border border-border bg-surface p-six">
      <Text variant="body">{message}</Text>
      <Link href="/admin/swaps" className="text-label font-medium text-accent underline">
        {backLabel}
      </Link>
    </div>
  );
}

function SubstituteEditorForm({
  ingredient,
  swaps,
  translationLocaleCount,
  save,
}: {
  ingredient: AdminSubstituteIngredient;
  swaps: readonly AdminSubstituteSwap[];
  translationLocaleCount: number;
  save: ReturnType<typeof useSaveAdminSubstitutes>;
}) {
  const t = useTranslations("admin");
  const [state, dispatch] = useReducer(editorReducer, undefined, () =>
    initialState(ingredient, swaps),
  );
  const [problems, setProblems] = useState<ReadonlyMap<string, SubstituteListProblem[]>>(
    () => new Map(),
  );
  const [confirmingEmpty, setConfirmingEmpty] = useState(false);
  const alcoholic = isAlcoholicCategory(ingredient.category);

  useLeaveGuard(state.dirty, t("swapConfirmLeave"));

  const rows = [...state.bar, ...state.na];
  const saveFailed = save.data && !save.data.ok ? save.data.message : null;
  const justSaved = save.data?.ok === true;
  const blockedByDoesntFit = state.doesntFit.length > 0;

  const submit = () => {
    const result = validateSubstituteList({
      ingredientId: ingredient.id,
      ingredientCategory: ingredient.category,
      swaps: rows.map((row) => ({
        substituteIngredientId: row.substituteIngredientId,
        category: row.category,
        ratio: row.ratio,
        note: row.note,
      })),
    });
    if (!result.ok) {
      setProblems(
        result.errors.reduce((map, { index, reason }) => {
          const id = rows[index]?.substituteIngredientId ?? "";
          return new Map(map).set(id, [...(map.get(id) ?? []), reason]);
        }, new Map<string, SubstituteListProblem[]>()),
      );
      return;
    }
    setProblems(new Map());
    setConfirmingEmpty(false);
    save.mutate(result.ranked);
  };

  const onSaveClick = () => {
    // Spec 0076 keeps "No good substitute" off spirits on purpose (AC-6).
    if (rows.length === 0 && alcoholic) {
      setConfirmingEmpty(true);
      return;
    }
    submit();
  };

  const sections: readonly { section: Section; title: string; hint: string }[] = alcoholic
    ? [
        { section: "bar", title: t("swapSectionBar"), hint: t("swapSectionBarHint") },
        { section: "na", title: t("swapSectionNa"), hint: t("swapSectionNaHint") },
      ]
    : [{ section: "bar", title: t("swapSectionOnly"), hint: t("swapSectionOnlyHint") }];

  return (
    <div className="flex flex-col gap-five">
      <IngredientHeader ingredient={ingredient} />

      <AddSwapPicker
        ingredient={ingredient}
        inList={[...rows, ...state.doesntFit.map((entry) => entry.row)].map(
          (row) => row.substituteIngredientId,
        )}
        barCount={state.bar.length}
        naCount={state.na.length}
        onAdd={(candidate) => {
          const placement = placeSubstitute(ingredient.category, candidate.category);
          if (placement.section === "doesnt_fit") return;
          dispatch({
            type: "add",
            section: placement.section,
            row: {
              substituteIngredientId: candidate.id,
              name: candidate.name,
              category: candidate.category,
              allergens: candidate.allergens,
              ratio: 1,
              loadedRatio: null,
              note: "",
              loadedNote: null,
              currentTranslationCount: 0,
            },
          });
        }}
      />

      {state.doesntFit.length > 0 && (
        <section
          aria-labelledby="swaps-doesnt-fit"
          className="flex flex-col gap-three rounded-large border border-danger bg-surface p-four"
        >
          <div className="flex flex-col gap-one">
            <Text variant="subheading" as="h2" id="swaps-doesnt-fit">
              {t("swapDoesntFitHeading")}
            </Text>
            <Text variant="bodySmall" muted>
              {t("swapDoesntFitHint")}
            </Text>
          </div>
          <ul className="flex flex-col gap-two">
            {state.doesntFit.map(({ row, reason }, index) => (
              <li
                key={row.substituteIngredientId}
                className="flex flex-wrap items-center justify-between gap-three rounded-medium border border-border p-three"
              >
                <div className="flex flex-wrap items-center gap-two">
                  <Text variant="label">{row.name}</Text>
                  <CategoryTag category={row.category} />
                  <Text variant="bodySmall" className="text-danger">
                    {t(REASON_KEYS[reason])}
                  </Text>
                </div>
                <Button
                  variant="secondary"
                  onClick={() => dispatch({ type: "removeDoesntFit", index })}
                >
                  {t("swapRemove")}
                </Button>
              </li>
            ))}
          </ul>
        </section>
      )}

      {sections.map(({ section, title, hint }) => {
        const list = state[section];
        const cap =
          section === "na" ? SUBSTITUTE_RULES.maxNonAlcoholic : SUBSTITUTE_RULES.maxPerIngredient;
        const headingId = `swaps-section-${section}`;
        return (
          <section
            key={section}
            aria-labelledby={headingId}
            className="flex flex-col gap-three rounded-large border border-border bg-surface p-four"
          >
            <div className="flex flex-wrap items-baseline justify-between gap-two">
              <div className="flex flex-col gap-one">
                <Text variant="subheading" as="h2" id={headingId}>
                  {title}
                </Text>
                <Text variant="bodySmall" muted>
                  {hint}
                </Text>
              </div>
              <Text variant="label" muted>
                {list.length}/{cap}
              </Text>
            </div>
            {list.length === 0 ? (
              <Text
                variant="bodySmall"
                muted
                className="rounded-medium border border-dashed border-border p-four text-center"
              >
                {t("swapSectionEmpty")}
              </Text>
            ) : (
              <ol className="flex flex-col gap-three">
                {list.map((row, index) => (
                  <SwapRow
                    key={row.substituteIngredientId}
                    row={row}
                    position={index + 1}
                    isFirst={index === 0}
                    isLast={index === list.length - 1}
                    ingredientAllergens={ingredient.allergens}
                    translationLocaleCount={translationLocaleCount}
                    problems={problems.get(row.substituteIngredientId) ?? []}
                    onRatio={(ratio) => dispatch({ type: "ratio", section, index, ratio })}
                    onNote={(note) => dispatch({ type: "note", section, index, note })}
                    onMove={(by) => dispatch({ type: "move", section, index, by })}
                    onRemove={() => dispatch({ type: "remove", section, index })}
                  />
                ))}
              </ol>
            )}
          </section>
        );
      })}

      <div className="sticky bottom-0 z-10 flex flex-col gap-three rounded-large border border-border bg-surface p-four shadow-lg">
        {confirmingEmpty && (
          <div
            role="alertdialog"
            aria-labelledby="swaps-confirm-empty"
            className="flex flex-col gap-three rounded-medium border border-danger p-three"
          >
            <Text variant="body" id="swaps-confirm-empty">
              {t("swapConfirmEmpty", { ingredient: ingredient.name })}
            </Text>
            <div className="flex flex-wrap gap-two">
              <Button onClick={submit}>{t("swapSaveAnyway")}</Button>
              {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the user just pressed the button that opened this confirm, so focus moves to its safe choice. */}
              <Button variant="secondary" onClick={() => setConfirmingEmpty(false)} autoFocus>
                {t("swapCancel")}
              </Button>
            </div>
          </div>
        )}
        <div className="flex flex-wrap items-center justify-between gap-three">
          <p role="status" className="text-body-small text-text-muted">
            {save.isPending
              ? t("swapSaving")
              : saveFailed !== null
                ? null
                : blockedByDoesntFit
                  ? t("swapDoesntFitBlocks")
                  : problems.size > 0
                    ? t("swapFixProblems")
                    : state.dirty
                      ? t("swapUnsaved")
                      : justSaved
                        ? t("swapSaved")
                        : null}
          </p>
          <div className="flex flex-wrap items-center gap-two">
            <MarkNotReviewed ingredient={ingredient} dirty={state.dirty} />
            <Button
              onClick={onSaveClick}
              disabled={save.isPending || blockedByDoesntFit || !state.dirty}
            >
              {t("swapSave")}
            </Button>
          </div>
        </div>
        {saveFailed !== null && (
          <p role="alert" className="text-body-small text-danger">
            {t("swapSaveFailed", { message: saveFailed })}
          </p>
        )}
      </div>
    </div>
  );
}

function CategoryTag({ category }: { category: string | null }) {
  const t = useTranslations("admin");
  return (
    <span className="inline-flex items-center rounded-full border border-border px-two py-one text-label text-text-muted">
      {category ?? t("swapCategoryNotSet")}
    </span>
  );
}

function IngredientHeader({ ingredient }: { ingredient: AdminSubstituteIngredient }) {
  const t = useTranslations("admin");
  const tRecipe = useTranslations("recipe");
  const format = useFormatter();

  const review =
    ingredient.source === null || ingredient.reviewedAt === null
      ? t("swapNotReviewed")
      : `${ingredient.source === "admin" ? t("swapReviewedByAdmin") : t("swapReviewedByScript")} · ${format.dateTime(new Date(ingredient.reviewedAt), { dateStyle: "medium" })}`;

  const allergens =
    ingredient.allergens === null
      ? t("swapAllergensNotSet")
      : ingredient.allergens.length === 0
        ? t("swapAllergensNone")
        : ingredient.allergens.map((allergen) => tRecipe(`allergenLabels.${allergen}`)).join(", ");

  return (
    <div className="flex flex-col gap-three rounded-large border border-border bg-surface-selected p-four">
      <Text variant="heading" as="h2">
        {ingredient.name}
      </Text>
      <dl className="grid grid-cols-1 gap-three sm:grid-cols-3">
        <div className="flex flex-col gap-one">
          <dt className="text-label text-text-muted">{t("swapCategory")}</dt>
          <dd>
            <CategoryTag category={ingredient.category} />
          </dd>
        </div>
        <div className="flex flex-col gap-one">
          <dt className="text-label text-text-muted">{t("swapAllergens")}</dt>
          <dd className="text-body text-text">{allergens}</dd>
        </div>
        <div className="flex flex-col gap-one">
          <dt className="text-label text-text-muted">{t("swapReview")}</dt>
          <dd className="text-body text-text">{review}</dd>
        </div>
      </dl>
    </div>
  );
}

function SwapRow({
  row,
  position,
  isFirst,
  isLast,
  ingredientAllergens,
  translationLocaleCount,
  problems,
  onRatio,
  onNote,
  onMove,
  onRemove,
}: {
  row: EditorRow;
  position: number;
  isFirst: boolean;
  isLast: boolean;
  ingredientAllergens: readonly Allergen[] | null;
  translationLocaleCount: number;
  problems: readonly SubstituteListProblem[];
  onRatio: (ratio: number) => void;
  onNote: (note: string) => void;
  onMove: (by: -1 | 1) => void;
  onRemove: () => void;
}) {
  const t = useTranslations("admin");
  const tRecipe = useTranslations("recipe");
  const id = useId();
  const allergens = addedAllergens(ingredientAllergens, row.allergens);
  const customRatio =
    row.loadedRatio !== null &&
    !(SUBSTITUTE_RATIO_PRESETS as readonly number[]).includes(row.loadedRatio)
      ? row.loadedRatio
      : null;
  const noteChanged = row.note.trim() !== (row.loadedNote ?? "");
  const problemId = `${id}-problems`;

  return (
    <li
      className={`flex flex-col gap-three rounded-medium border p-three ${
        problems.length > 0 ? "border-danger" : "border-border"
      }`}
    >
      <fieldset
        className="flex flex-col gap-three"
        aria-describedby={problems.length > 0 ? problemId : undefined}
      >
        <legend className="sr-only">{row.name}</legend>
        <div className="flex flex-wrap items-center justify-between gap-two">
          <div className="flex flex-wrap items-center gap-two">
            <span
              aria-hidden="true"
              className="inline-flex size-six items-center justify-center rounded-full bg-accent text-label text-accent-text"
            >
              {position}
            </span>
            <Text variant="label">{row.name}</Text>
            <CategoryTag category={row.category} />
          </div>
          <div className="flex flex-wrap gap-two">
            <Button variant="secondary" onClick={() => onMove(-1)} disabled={isFirst}>
              {t("swapMoveUp")}
            </Button>
            <Button variant="secondary" onClick={() => onMove(1)} disabled={isLast}>
              {t("swapMoveDown")}
            </Button>
            <Button variant="secondary" onClick={onRemove}>
              {t("swapRemove")}
            </Button>
          </div>
        </div>

        <div className="grid grid-cols-1 gap-three sm:grid-cols-[auto_1fr]">
          <div className="flex flex-col gap-one">
            <label htmlFor={`${id}-ratio`} className="text-label font-medium text-text">
              {t("swapRatio")}
            </label>
            <select
              id={`${id}-ratio`}
              value={String(row.ratio)}
              onChange={(event) => onRatio(Number(event.target.value))}
              className="rounded-small border border-border bg-surface px-three py-two text-body text-text"
            >
              {customRatio !== null && (
                <option value={String(customRatio)}>
                  {t("swapRatioCustom", { value: String(customRatio) })}
                </option>
              )}
              {SUBSTITUTE_RATIO_PRESETS.map((preset) => (
                <option key={preset} value={String(preset)}>
                  {`${preset}×`}
                </option>
              ))}
            </select>
          </div>
          <div className="flex flex-col gap-one">
            <label htmlFor={`${id}-note`} className="text-label font-medium text-text">
              {t("swapNote")}
            </label>
            <input
              id={`${id}-note`}
              value={row.note}
              onChange={(event) => onNote(event.target.value)}
              aria-describedby={`${id}-note-hint`}
              className="w-full rounded-small border border-border bg-surface px-three py-two text-body text-text placeholder:text-text-muted"
            />
            <span id={`${id}-note-hint`} className="text-body-small text-text-muted">
              {noteChanged
                ? t("swapTranslationsUpdate")
                : row.loadedNote !== null
                  ? t("swapTranslated", {
                      n: row.currentTranslationCount,
                      total: translationLocaleCount,
                    })
                  : t("swapNoteHint")}
            </span>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-two">
          {allergens.unknown ? (
            <span className="inline-flex items-center rounded-full border border-danger px-two py-one text-label text-danger">
              {t("swapCheckAllergens")}
            </span>
          ) : allergens.added.length > 0 ? (
            <>
              <Text variant="label" muted>
                {t("swapAddsAllergens")}
              </Text>
              {allergens.added.map((allergen) => (
                <span
                  key={allergen}
                  className="inline-flex items-center rounded-full border border-border px-two py-one text-label text-text"
                >
                  {tRecipe(`allergenLabels.${allergen}`)}
                </span>
              ))}
            </>
          ) : null}
        </div>

        {problems.length > 0 && (
          <ul id={problemId} className="flex flex-col gap-one">
            {problems.map((problem) => (
              <li key={problem} className="text-body-small text-danger">
                {t(PROBLEM_KEYS[problem])}
              </li>
            ))}
          </ul>
        )}
      </fieldset>
    </li>
  );
}

function MarkNotReviewed({
  ingredient,
  dirty,
}: {
  ingredient: AdminSubstituteIngredient;
  dirty: boolean;
}) {
  const t = useTranslations("admin");
  const clear = useClearAdminSubstitutesReview(ingredient.id);
  const [confirming, setConfirming] = useState(false);

  // AC-7: hidden for an ingredient that is not reviewed.
  if (ingredient.reviewedAt === null) return null;

  const failed = clear.data && !clear.data.ok ? clear.data.message : null;

  if (confirming) {
    return (
      <div
        role="alertdialog"
        aria-labelledby="swaps-confirm-clear"
        className="flex flex-col gap-two"
      >
        <Text variant="bodySmall" id="swaps-confirm-clear">
          {t("swapConfirmMarkNotReviewed")}
        </Text>
        <div className="flex gap-two">
          <Button
            variant="secondary"
            disabled={clear.isPending}
            onClick={() => clear.mutate(undefined, { onSettled: () => setConfirming(false) })}
          >
            {t("swapMarkNotReviewed")}
          </Button>
          {/* eslint-disable-next-line jsx-a11y/no-autofocus -- the user just pressed the button that opened this confirm, so focus moves to its safe choice. */}
          <Button variant="secondary" onClick={() => setConfirming(false)} autoFocus>
            {t("swapCancel")}
          </Button>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-end gap-one">
      <Button
        variant="secondary"
        disabled={dirty || clear.isPending}
        aria-describedby={dirty ? "swaps-clear-disabled" : undefined}
        onClick={() => setConfirming(true)}
      >
        {t("swapMarkNotReviewed")}
      </Button>
      {dirty && (
        <span id="swaps-clear-disabled" className="text-body-small text-text-muted">
          {t("swapMarkNotReviewedDisabled")}
        </span>
      )}
      {failed !== null && (
        <span role="alert" className="text-body-small text-danger">
          {t("swapSaveFailed", { message: failed })}
        </span>
      )}
    </div>
  );
}

const MAX_OPTIONS = 50;

/** Type ahead over every ingredient (AC-5), a WAI-ARIA combobox with a listbox popup. */
function AddSwapPicker({
  ingredient,
  inList,
  barCount,
  naCount,
  onAdd,
}: {
  ingredient: AdminSubstituteIngredient;
  inList: readonly string[];
  barCount: number;
  naCount: number;
  onAdd: (candidate: SubstituteCandidate) => void;
}) {
  const t = useTranslations("admin");
  const candidates = useSubstituteCandidates();
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);
  const id = useId();
  const listId = `${id}-list`;

  const options = useMemo(() => {
    if (!candidates.data?.ok) return [];
    const needle = query.trim().toLowerCase();
    const excluded = new Set([ingredient.id, ...inList]);
    return candidates.data.items
      .filter(
        (candidate) =>
          !excluded.has(candidate.id) &&
          (needle === "" || candidate.name.toLowerCase().includes(needle)),
      )
      .slice(0, MAX_OPTIONS)
      .map((candidate) => ({
        candidate,
        block: substituteCandidateBlock({
          ingredientCategory: ingredient.category,
          candidateCategory: candidate.category,
          barCount,
          naCount,
        }),
      }));
  }, [candidates.data, query, ingredient, inList, barCount, naCount]);

  const pick = (index: number) => {
    const option = options[index];
    if (!option || option.block !== null) return;
    onAdd(option.candidate);
    setQuery("");
    setOpen(false);
    inputRef.current?.focus();
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    if (event.key === "ArrowDown") {
      event.preventDefault();
      setOpen(true);
      setActive((current) => Math.min(current + 1, Math.max(options.length - 1, 0)));
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActive((current) => Math.max(current - 1, 0));
    } else if (event.key === "Enter" && open) {
      event.preventDefault();
      pick(active);
    } else if (event.key === "Escape") {
      setOpen(false);
    }
  };

  const failed = candidates.data !== undefined && !candidates.data.ok;
  const showList = open && query.trim() !== "";

  return (
    <div className="relative flex flex-col gap-one rounded-large border border-border bg-surface p-four">
      <label htmlFor={`${id}-input`} className="text-subheading font-display font-medium text-text">
        {t("swapAdd")}
      </label>
      <Text variant="bodySmall" muted id={`${id}-hint`}>
        {t("swapAddHint")}
      </Text>
      <input
        ref={inputRef}
        id={`${id}-input`}
        role="combobox"
        aria-expanded={showList}
        aria-controls={listId}
        aria-autocomplete="list"
        aria-describedby={`${id}-hint`}
        aria-activedescendant={showList && options[active] ? `${id}-opt-${active}` : undefined}
        placeholder={t("swapAddPlaceholder")}
        value={query}
        disabled={candidates.isPending || failed}
        onChange={(event) => {
          setQuery(event.target.value);
          setActive(0);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => setOpen(false)}
        onKeyDown={onKeyDown}
        className="mt-two w-full max-w-lg rounded-small border border-border bg-surface px-three py-two text-body text-text placeholder:text-text-muted"
      />
      {failed && (
        <span role="alert" className="text-body-small text-danger">
          {t("swapAddLoadFailed")}
        </span>
      )}
      <ul
        id={listId}
        role="listbox"
        hidden={!showList}
        className="absolute left-four right-four top-full z-20 mt-one max-h-80 max-w-lg overflow-y-auto rounded-medium border border-border bg-surface p-one shadow-lg"
      >
        {options.length === 0 ? (
          <li role="presentation" className="px-three py-two text-body-small text-text-muted">
            {t("swapAddNoMatches")}
          </li>
        ) : (
          options.map(({ candidate, block }, index) => (
            // eslint-disable-next-line jsx-a11y/click-events-have-key-events -- keyboard picks go through the combobox input (aria-activedescendant), the WAI-ARIA combobox pattern.
            <li
              key={candidate.id}
              id={`${id}-opt-${index}`}
              role="option"
              aria-selected={index === active}
              aria-disabled={block !== null}
              // Keep focus in the input so blur doesn't close the list first.
              onMouseDown={(event) => event.preventDefault()}
              onClick={() => pick(index)}
              onMouseEnter={() => setActive(index)}
              className={`flex items-center justify-between gap-three rounded-small px-three py-two text-body ${
                index === active ? "bg-surface-selected" : ""
              } ${block !== null ? "cursor-not-allowed text-text-muted" : "cursor-pointer text-text"}`}
            >
              <span>{candidate.name}</span>
              <span className="flex items-center gap-two">
                <span className="text-label text-text-muted">
                  {candidate.category ?? t("swapCategoryNotSet")}
                </span>
                {block !== null && (
                  <span className="text-label text-danger">{t(REASON_KEYS[block])}</span>
                )}
              </span>
            </li>
          ))
        )}
      </ul>
    </div>
  );
}
