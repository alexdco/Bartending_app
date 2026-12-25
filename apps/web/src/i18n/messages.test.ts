import { readFileSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { NON_DEFAULT_LOCALES } from "@bartendingapp/shared";

// Spec 0046 build step 4: the message types come from en.json, so every
// other locale's file must hold exactly the same key paths, no more, no fewer.

type Tree = { readonly [key: string]: string | Tree };

const read = (locale: string): Tree =>
  JSON.parse(readFileSync(join(__dirname, "../../messages", `${locale}.json`), "utf8"));

const keyPaths = (tree: Tree, prefix = ""): readonly string[] =>
  Object.entries(tree)
    .flatMap(([key, value]) =>
      typeof value === "string" ? [prefix + key] : keyPaths(value, `${prefix}${key}.`),
    )
    .sort();

describe("web message files", () => {
  it.each(NON_DEFAULT_LOCALES)("%s.json has the same key paths as en.json", (locale) => {
    expect(keyPaths(read(locale))).toEqual(keyPaths(read("en")));
  });
});

describe("search sort strings (spec 0061 AC-11)", () => {
  it.each(["en", ...NON_DEFAULT_LOCALES])("%s.json has non empty sort labels", (locale) => {
    const search = read(locale).search as Tree;
    for (const key of ["sortLabel", "sortPopular", "sortAz"]) {
      expect(typeof search[key] === "string" && search[key] !== "").toBe(true);
    }
  });
});

// covers: spec 0071 AC-13. A translation that drops `{name}` would read
// "Share" or "Print" to a screen reader, with no recipe name.
describe("recipe share and print strings (spec 0071 AC-13)", () => {
  it.each(["en", ...NON_DEFAULT_LOCALES])(
    "%s.json names the recipe in both icon labels",
    (locale) => {
      const recipe = read(locale).recipe as Tree;
      expect(recipe.shareLabel).toContain("{name}");
      expect(recipe.printLabel).toContain("{name}");
    },
  );

  it.each(["en", ...NON_DEFAULT_LOCALES])("%s.json has non empty share notices", (locale) => {
    const recipe = read(locale).recipe as Tree;
    for (const key of ["linkCopied", "copyFailed", "shareLinkField"]) {
      expect(typeof recipe[key] === "string" && recipe[key] !== "").toBe(true);
    }
  });
});
