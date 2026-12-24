import { describe, expect, it } from "vitest";

import { submissionDraftsEqual, type SubmissionDraft } from "./submission-draft";

// Spec 0104 AC-5: what counts as unsaved work on the new recipe form.

const blank: SubmissionDraft = {
  name: "",
  ingredients: [{ name: "", measure: "" }],
  instructions: "",
  glass: "",
  alcoholicStatus: "alcoholic",
  note: "",
  displayName: "",
  photoChange: { kind: "keep" },
};

const prefill: SubmissionDraft = {
  ...blank,
  name: "My Negroni",
  ingredients: [
    { name: "Gin", measure: "1 oz" },
    { name: "Campari", measure: "1 oz" },
  ],
  instructions: "Stir with ice.",
  glass: "Rocks",
};

describe("submissionDraftsEqual", () => {
  it("treats an untouched blank form as clean", () => {
    expect(submissionDraftsEqual(blank, blank)).toBe(true);
  });

  it("treats an untouched prefilled form as clean", () => {
    expect(submissionDraftsEqual({ ...prefill }, prefill)).toBe(true);
  });

  it("ignores spaces only edits", () => {
    expect(submissionDraftsEqual({ ...blank, name: "   " }, blank)).toBe(true);
    expect(submissionDraftsEqual({ ...prefill, glass: " Rocks " }, prefill)).toBe(true);
  });

  it("ignores ingredient lines left empty", () => {
    const extraRow = { ...blank, ingredients: [...blank.ingredients, { name: " ", measure: "" }] };
    expect(submissionDraftsEqual(extraRow, blank)).toBe(true);
  });

  it.each([
    ["name", { name: "Paper Plane" }],
    ["instructions", { instructions: "Shake." }],
    ["glass", { glass: "Coupe" }],
    ["note", { note: "My twist" }],
    ["display name", { displayName: "Alex" }],
    ["alcoholic status", { alcoholicStatus: "non_alcoholic" }],
  ] as const)("sees a changed %s", (_label, patch) => {
    expect(submissionDraftsEqual({ ...blank, ...patch }, blank)).toBe(false);
  });

  it("sees an ingredient typed, changed, or removed", () => {
    expect(
      submissionDraftsEqual({ ...blank, ingredients: [{ name: "Gin", measure: "" }] }, blank),
    ).toBe(false);
    expect(
      submissionDraftsEqual(
        { ...prefill, ingredients: [{ name: "Gin", measure: "2 oz" }, prefill.ingredients[1]!] },
        prefill,
      ),
    ).toBe(false);
    expect(
      submissionDraftsEqual({ ...prefill, ingredients: prefill.ingredients.slice(0, 1) }, prefill),
    ).toBe(false);
  });

  it("sees a photo added or removed", () => {
    expect(submissionDraftsEqual({ ...blank, photoChange: { kind: "remove" } }, blank)).toBe(false);
  });
});
