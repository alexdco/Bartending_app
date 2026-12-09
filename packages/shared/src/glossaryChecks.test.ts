import { describe, expect, it } from "vitest";
import type { GlossaryTerm } from "./glossary";
import {
  formOccurrenceCount,
  longerWordsForForm,
  termLinkCount,
  termLinkCounts,
  toGlossaryCheckTexts,
} from "./glossaryChecks";

const term = (slug: string, forms: string[]): GlossaryTerm => ({
  slug,
  name: slug,
  definition: slug,
  forms,
  learnArticle: null,
});

describe("formOccurrenceCount", () => {
  const texts = toGlossaryCheckTexts([
    "Dry shake, then shake again. Shake well.",
    "Stir with ice.",
    "Shaker ready: shake it.",
  ]);

  it("counts each text once however often the form matches", () => {
    expect(formOccurrenceCount("shake", "en", texts)).toBe(2);
  });

  it("respects word boundaries outside ja, ko, zh", () => {
    expect(formOccurrenceCount("shak", "en", texts)).toBe(0);
    expect(formOccurrenceCount("Shaker", "en", texts)).toBe(1);
  });

  it("matches plain substrings in ja, ko, zh", () => {
    const zh = toGlossaryCheckTexts(["先干摇，再加冰摇匀。", "搅拌均匀。"]);
    expect(formOccurrenceCount("干摇", "zh", zh)).toBe(1);
    expect(formOccurrenceCount("摇", "zh", zh)).toBe(1);
  });

  it("is 0 for a blank form", () => {
    expect(formOccurrenceCount("  ", "en", texts)).toBe(0);
  });
});

describe("longerWordsForForm", () => {
  it("lists names that hold the form inside a longer word", () => {
    expect(longerWordsForForm("셰이크", "ko", ["밀크셰이크", "셰이크"], [])).toEqual([
      "밀크셰이크",
    ]);
  });

  it("for ko, also lists instruction words that hold it after their start", () => {
    const texts = toGlossaryCheckTexts(["잘 셰이크하세요. 밀크셰이크처럼."]);
    expect(longerWordsForForm("셰이크", "ko", [], texts)).toEqual(["밀크셰이크처럼"]);
  });

  it("caps the list at 5", () => {
    const names = ["a干摇", "b干摇", "c干摇", "d干摇", "e干摇", "f干摇"];
    expect(longerWordsForForm("干摇", "zh", names, [])).toHaveLength(5);
  });
});

describe("termLinkCounts", () => {
  it("lets the longest form win, every term competing", () => {
    const texts = toGlossaryCheckTexts([
      "Dry shake the egg white.",
      "Shake hard.",
      "Dry shake, then shake.",
    ]);
    const terms = [term("dry-shake", ["dry shake"]), term("shake", ["shake"])];
    const counts = termLinkCounts(terms, "en", texts);
    expect(counts.get("dry-shake")).toBe(2);
    expect(counts.get("shake")).toBe(2);
    expect(termLinkCount(terms, "en", texts, "shake")).toBe(2);
    expect(termLinkCount(terms, "en", texts, "stir")).toBe(0);
  });
});
