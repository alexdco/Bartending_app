import type { SubmissionFormIngredient, SubmissionPhotoChange } from "@bartendingapp/shared";

// Spec 0104 AC-5: whether a new recipe form holds unsaved work, compared with
// the values it opened with (blank defaults, or a saved version's prefill).

export interface SubmissionDraft {
  readonly name: string;
  readonly ingredients: readonly SubmissionFormIngredient[];
  readonly instructions: string;
  readonly glass: string;
  readonly alcoholicStatus: string;
  readonly note: string;
  readonly displayName: string;
  readonly photoChange: SubmissionPhotoChange;
}

// A row with nothing typed in it is not work: adding an empty line and
// leaving it blank loses nothing.
const filledRows = (
  rows: readonly SubmissionFormIngredient[],
): readonly { readonly name: string; readonly measure: string }[] =>
  rows
    .map((row) => ({ name: row.name.trim(), measure: row.measure.trim() }))
    .filter((row) => row.name !== "" || row.measure !== "");

const sameRows = (
  a: readonly SubmissionFormIngredient[],
  b: readonly SubmissionFormIngredient[],
): boolean => {
  const left = filledRows(a);
  const right = filledRows(b);
  return (
    left.length === right.length &&
    left.every((row, i) => row.name === right[i]?.name && row.measure === right[i]?.measure)
  );
};

const TEXT_FIELDS = ["name", "instructions", "glass", "note", "displayName"] as const;

/** True when nothing closing would throw away differs, ignoring outer spaces. */
export const submissionDraftsEqual = (
  current: SubmissionDraft,
  baseline: SubmissionDraft,
): boolean =>
  TEXT_FIELDS.every((field) => current[field].trim() === baseline[field].trim()) &&
  current.alcoholicStatus === baseline.alcoholicStatus &&
  sameRows(current.ingredients, baseline.ingredients) &&
  current.photoChange.kind === "keep" &&
  baseline.photoChange.kind === "keep";
