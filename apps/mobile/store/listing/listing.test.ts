import { describe, expect, it } from "vitest";

import { BANNED_RANKING_WORDS } from "./banned";
import { STORE_LISTINGS } from "./index";
import {
  codePointLength,
  containsBanned,
  findListingIssues,
  formatIssue,
  normalizeWords,
} from "./rules";
import { STORE_LIMITS, type StoreListing } from "./types";

// Grows to all six listing locales as each native rewrite lands (spec 0057, task 3).
const EXPECTED_LOCALES = ["en"];

const issuesFor = (listing: StoreListing) =>
  findListingIssues(listing, BANNED_RANKING_WORDS[listing.locale]).map(formatIssue);

const english = STORE_LISTINGS.find((listing) => listing.locale === "en");
if (english === undefined) throw new Error("the English listing is missing");

const withAppStore = (patch: Partial<StoreListing["appStore"]>): StoreListing => ({
  ...english,
  appStore: { ...english.appStore, ...patch },
});

describe("store listings", () => {
  it("covers exactly the expected locales, once each", () => {
    expect(STORE_LISTINGS.map((listing) => listing.locale).sort()).toEqual(
      [...EXPECTED_LOCALES].sort(),
    );
  });

  it.each(STORE_LISTINGS.map((listing) => [listing.locale, listing] as const))(
    "%s passes every listing rule",
    (_, listing) => {
      expect(issuesFor(listing)).toEqual([]);
    },
  );
});

describe("length limits", () => {
  it("counts a CJK character as one", () => {
    expect(codePointLength("鸡尾酒")).toBe(3);
  });

  it("names the locale and field when a description is one over 4000", () => {
    const filler = "x".repeat(STORE_LIMITS.appStoreDescription - english.ageLine.length - 1);
    const atLimit = withAppStore({ description: `${filler} ${english.ageLine}` });
    expect(codePointLength(atLimit.appStore.description)).toBe(4000);
    expect(issuesFor(atLimit)).toEqual([]);
    const over = withAppStore({ description: `x${atLimit.appStore.description}` });
    expect(issuesFor(over)).toContain(
      "en appStore.description is 4001 characters, over the 4000 limit",
    );
  });

  it("counts keyword commas toward the 100 limit", () => {
    const keywords = ["abcdefghi", "jklmnopqr"].flatMap((word) => Array(5).fill(word));
    const distinct = keywords.map((word, index) => `${word}${"abcdefghij"[index]}`);
    // 10 keywords of 10 letters plus 9 commas is 109.
    expect(issuesFor(withAppStore({ keywords: distinct }))).toContain(
      "en appStore.keywords is 109 characters, over the 100 limit",
    );
  });

  it("flags an empty field", () => {
    expect(issuesFor(withAppStore({ subtitle: "  " }))).toContain("en appStore.subtitle is empty");
  });
});

describe("brand prefix", () => {
  it("requires the name to start with Cocktailist plus a phrase", () => {
    expect(issuesFor(withAppStore({ name: "Cocktail Recipes" }))).toContain(
      'en appStore.name must start with "Cocktailist" followed by a keyword phrase',
    );
    expect(issuesFor(withAppStore({ name: "Cocktailist" }))).toContain(
      'en appStore.name must start with "Cocktailist" followed by a keyword phrase',
    );
  });
});

describe("keywords", () => {
  it("normalizes accents, case, and French apostrophes", () => {
    expect(normalizeWords("Recettes d'Été")).toEqual(["recettes", "d", "ete"]);
  });

  it("rejects a keyword that repeats a subtitle word", () => {
    expect(issuesFor(withAppStore({ keywords: ["gin", "Drinks"] }))).toContain(
      'en appStore.keywords "drinks" already appears in the name or subtitle',
    );
  });

  it("rejects duplicates and commas", () => {
    const issues = issuesFor(withAppStore({ keywords: ["gin", "Gin", "rum,vodka"] }));
    expect(issues).toContain('en appStore.keywords "gin" appears more than once');
    expect(issues).toContain(
      'en appStore.keywords "rum,vodka" must be non empty, with no comma and no surrounding spaces',
    );
  });

  it("uses substrings for ja and zh", () => {
    const zh: StoreListing = {
      ...english,
      locale: "zh",
      appStore: {
        ...english.appStore,
        name: "Cocktailist：鸡尾酒配方",
        subtitle: "用家里现有的酒调饮品",
        keywords: ["鸡尾酒", "调酒师"],
      },
    };
    const issues = findListingIssues(zh, []).map(formatIssue);
    expect(issues).toContain(
      'zh appStore.keywords "鸡尾酒" already appears in the name or subtitle',
    );
    expect(issues.some((issue) => issue.includes("调酒师"))).toBe(false);
  });
});

describe("content rules", () => {
  it("requires both descriptions to end with the age line", () => {
    expect(issuesFor(withAppStore({ description: "Make drinks." }))).toContain(
      "en appStore.description must end with the age line",
    );
  });

  it('rejects "#1", an emoji, and a digit', () => {
    const issues = issuesFor(withAppStore({ promotionalText: "The #1 bar app 🍸" }));
    expect(issues).toContain('en appStore.promotionalText contains the banned ranking word "#1"');
    expect(issues).toContain("en appStore.promotionalText contains a number");
    expect(issues).toContain("en appStore.promotionalText contains an emoji");
  });

  it("matches Latin banned words as whole words only", () => {
    expect(containsBanned("The best margarita", "best")).toBe(true);
    expect(containsBanned("Bestow a stop", "best")).toBe(false);
    expect(containsBanned("Stop here", "top")).toBe(false);
    expect(containsBanned("Le meilleur cocktail", "meilleur")).toBe(true);
    expect(containsBanned("Es el número uno", "número uno")).toBe(true);
    expect(containsBanned("排名第一的应用", "第一")).toBe(true);
  });
});
