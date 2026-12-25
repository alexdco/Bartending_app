import { describe, expect, it } from "vitest";
import {
  parseVersionSubmission,
  submissionValuesFromVersion,
  versionAlcoholicStatusPrefill,
  versionSubmissionContent,
  versionSubmitAction,
  type RecipeVersionDetail,
  type RecipeVersionLine,
  type VersionSubmission,
} from "./recipeVersions";
import { toSaveSubmissionError } from "./submissions/errors";
import { submissionSaveMessage } from "./submissions/messages";
import { toRecipeBasedOn } from "./submissions/credit";

// Spec 0083 milestone 3: the submission link and the riff credit.

const line = (
  ingredientId: string | null,
  name: string,
  storedName: string,
  measure: string | null,
  sortOrder: number,
): RecipeVersionLine => ({
  sortOrder,
  ingredientId,
  name,
  storedName,
  measure,
  amountValue: null,
  amountMaxValue: null,
  amountUnit: null,
  category: null,
  isStaple: false,
  allergens: null,
  abv: null,
  volumeRole: null,
});

const version = (overrides: Partial<RecipeVersionDetail> = {}): RecipeVersionDetail => ({
  id: "v1",
  name: "Spicy Margarita",
  instructions: "Shake hard.\nStrain.",
  origin: "recipe_page",
  createdAt: "2026-12-05T10:00:00.123456+00:00",
  updatedAt: "2026-12-05T10:00:00.123456+00:00",
  originalChanged: false,
  lines: [
    line("tequila", "Tequila", "Tequila", "2 oz", 0),
    line(null, "Jalapeño slice", "Jalapeño slice", null, 1),
  ],
  submission: null,
  recipeId: "r1",
  originalName: "Margarita",
  originalVisible: true,
  originalDisplayName: "Margarita",
  originalBaseName: "Margarita",
  originalGlass: "Coupe",
  originalAlcoholicStatus: "alcoholic",
  originalImageUrl: null,
  mocktailSafe: false,
  ...overrides,
});

const submission = (overrides: Partial<VersionSubmission> = {}): VersionSubmission => ({
  id: "s1",
  status: "pending",
  rejectionReason: null,
  approvedRecipeId: null,
  approvedRecipeRemoved: false,
  ...overrides,
});

describe("parseVersionSubmission (AC-16)", () => {
  it("reads the jsonb the version reads return", () => {
    expect(
      parseVersionSubmission({
        id: "s1",
        status: "approved",
        rejection_reason: null,
        approved_recipe_id: "r9",
        approved_recipe_removed: true,
      }),
    ).toEqual(
      submission({ status: "approved", approvedRecipeId: "r9", approvedRecipeRemoved: true }),
    );
  });

  it("is null for none, an unknown status, or a malformed value", () => {
    expect(parseVersionSubmission(null)).toBeNull();
    expect(parseVersionSubmission({ id: "s1", status: "withdrawn" })).toBeNull();
    expect(parseVersionSubmission({ status: "pending" })).toBeNull();
    expect(parseVersionSubmission([])).toBeNull();
  });
});

describe("versionSubmitAction (AC-15, AC-16)", () => {
  it("offers Submit with no submission or after one is published", () => {
    expect(versionSubmitAction(null)).toEqual({ kind: "submit" });
    expect(versionSubmitAction(submission({ status: "approved" }))).toEqual({ kind: "submit" });
  });

  it("waits while one is pending", () => {
    expect(versionSubmitAction(submission())).toEqual({ kind: "waiting" });
  });

  it("reopens a rejected submission", () => {
    expect(versionSubmitAction(submission({ id: "s7", status: "rejected" }))).toEqual({
      kind: "resubmit",
      submissionId: "s7",
    });
  });
});

describe("versionAlcoholicStatusPrefill (AC-15)", () => {
  it("is non alcoholic for a mocktail safe version, whatever the original", () => {
    expect(versionAlcoholicStatusPrefill(version({ mocktailSafe: true }))).toBe("non_alcoholic");
  });

  it("is the original's status otherwise, and unknown for anything else", () => {
    expect(versionAlcoholicStatusPrefill(version())).toBe("alcoholic");
    expect(versionAlcoholicStatusPrefill(version({ originalAlcoholicStatus: "optional" }))).toBe(
      "optional",
    );
    expect(versionAlcoholicStatusPrefill(version({ originalAlcoholicStatus: null }))).toBe(
      "unknown",
    );
    expect(versionAlcoholicStatusPrefill(version({ originalAlcoholicStatus: "Alcoholic" }))).toBe(
      "unknown",
    );
  });
});

describe("submission prefill from a version (AC-15, AC-16)", () => {
  it("uses the localized name for linked lines and the stored text for free text", () => {
    const content = versionSubmissionContent(
      version({
        lines: [
          line("tequila", "Tequila (es)", "Tequila", "2 oz", 0),
          line(null, "ignored", "Jalapeño slice", null, 1),
        ],
      }),
    );
    expect(content.ingredients).toEqual([
      { name: "Tequila (es)", measure: "2 oz" },
      { name: "Jalapeño slice", measure: "" },
    ]);
  });

  it("fills name, lines, instructions, glass, and status, leaving note and name empty", () => {
    expect(submissionValuesFromVersion(version())).toEqual({
      name: "Spicy Margarita",
      ingredients: [
        { name: "Tequila", measure: "2 oz" },
        { name: "Jalapeño slice", measure: "" },
      ],
      instructions: "Shake hard.\nStrain.",
      glass: "Coupe",
      alcoholicStatus: "alcoholic",
      note: "",
      displayName: "",
    });
  });

  it("leaves the glass empty once the original has none", () => {
    expect(submissionValuesFromVersion(version({ originalGlass: null })).glass).toBe("");
  });
});

describe("submission errors from a version", () => {
  it("maps version_pending and invalid_version to their messages", () => {
    const pending = toSaveSubmissionError({ code: "P0001", message: "version_pending" });
    const invalid = toSaveSubmissionError({ code: "P0001", message: "invalid_version" });
    expect(pending).toEqual({ reason: "version_pending" });
    expect(invalid).toEqual({ reason: "invalid_version" });
    expect(submissionSaveMessage(pending)).toEqual({ key: "errorVersionPending" });
    expect(submissionSaveMessage(invalid)).toEqual({ key: "errorInvalidVersion" });
  });
});

describe("toRecipeBasedOn (AC-17)", () => {
  it("reads id, translated name, and base name", () => {
    expect(toRecipeBasedOn({ id: "r1", name: "Margarita (ja)", base_name: "Margarita" })).toEqual({
      id: "r1",
      name: "Margarita (ja)",
      baseName: "Margarita",
    });
  });

  it("is null when the original is not visible or the value is malformed", () => {
    expect(toRecipeBasedOn(null)).toBeNull();
    expect(toRecipeBasedOn({ id: "r1" })).toBeNull();
    expect(toRecipeBasedOn({ id: "r1", name: "  " })).toBeNull();
    expect(toRecipeBasedOn("r1")).toBeNull();
  });
});
