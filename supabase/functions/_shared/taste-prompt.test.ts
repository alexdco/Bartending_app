import { describe, expect, it } from "vitest";
import { TASTE_AXES as SHARED_TASTE_AXES } from "../../../packages/shared/src/tasteProfile";
import { TASTE_AXES, tastePromptLine } from "./taste-prompt";

const NEUTRAL = {
  sweet: 0,
  sour: 0,
  bitter: 0,
  boozy: 0,
  fruity: 0,
  refreshing: 0,
  creamy: 0,
  spicy: 0,
};

describe("tastePromptLine (spec 0081 AC-14)", () => {
  it("mirrors the shared taste axes in the same order", () => {
    expect(TASTE_AXES).toEqual(SHARED_TASTE_AXES);
  });

  it("is empty with no profile, so the prompt is unchanged", () => {
    expect(tastePromptLine(null, false)).toBe("");
    expect(tastePromptLine(undefined, true)).toBe("");
  });

  it("is empty when no value is +2 or -2", () => {
    expect(tastePromptLine(NEUTRAL, false)).toBe("");
    expect(tastePromptLine({ ...NEUTRAL, sour: 1, sweet: -1, bitter: 1 }, false)).toBe("");
  });

  it("names the +2 tastes and the -2 tastes, in quiz order", () => {
    expect(
      tastePromptLine({ ...NEUTRAL, fruity: 2, sour: 2, sweet: -2, bitter: -2, spicy: 1 }, false),
    ).toBe("The user's taste leans toward sour, fruity drinks. Avoid sweet, bitter flavors.");
  });

  it("has only the part that applies", () => {
    expect(tastePromptLine({ ...NEUTRAL, creamy: 2 }, false)).toBe(
      "The user's taste leans toward creamy drinks.",
    );
    expect(tastePromptLine({ ...NEUTRAL, bitter: -2 }, false)).toBe("Avoid bitter flavors.");
  });

  it("calls boozy Strong, and leaves it out in mocktails only mode (AC-9)", () => {
    const row = { ...NEUTRAL, boozy: 2, sour: -2 };
    expect(tastePromptLine(row, false)).toBe(
      "The user's taste leans toward strong drinks. Avoid sour flavors.",
    );
    expect(tastePromptLine(row, true)).toBe("Avoid sour flavors.");
    expect(tastePromptLine({ ...NEUTRAL, boozy: -2 }, true)).toBe("");
  });

  it("ignores null and missing columns", () => {
    expect(tastePromptLine({ sour: null, sweet: 2 }, false)).toBe(
      "The user's taste leans toward sweet drinks.",
    );
  });
});
