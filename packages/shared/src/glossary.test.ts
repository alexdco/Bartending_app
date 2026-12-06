import { describe, expect, it, vi } from "vitest";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "./database.types";
import {
  createGlossaryMatcher,
  fetchGlossary,
  findGlossaryMatches,
  foldGlossaryText,
  glossaryReadMoreArticle,
  withoutGlossaryArticle,
  toGlossaryTerm,
  type GlossarySegment,
  type GlossaryTerm,
} from "./glossary";

const term = (slug: string, forms: readonly string[]): GlossaryTerm => ({
  slug,
  name: slug,
  definition: `${slug} definition`,
  forms,
  learnArticle: null,
});

const joined = (segments: readonly GlossarySegment[]): string =>
  segments.map((s) => (typeof s === "string" ? s : s.text)).join("");

const termsOf = (segments: readonly GlossarySegment[]) =>
  segments.filter((s): s is { slug: string; text: string } => typeof s !== "string");

describe("foldGlossaryText", () => {
  it("folds case, curly apostrophes, and whitespace runs", () => {
    expect(foldGlossaryText("Dry  Shake’s").folded).toBe("dry shake's");
    expect(foldGlossaryText("a b\n\tc").folded).toBe("a b c");
  });

  it("composes to NFC and maps each folded index back to the original", () => {
    const { folded, toOriginal } = foldGlossaryText("Café  X");
    expect(folded).toBe("café x");
    expect(toOriginal).toEqual([0, 1, 2, 3, 5, 7, 8]);
  });
});

describe("findGlossaryMatches", () => {
  const matcher = createGlossaryMatcher(
    [term("dry-shake", ["dry shake", "dry-shake"]), term("shake", ["shake"])],
    "en",
  );

  it("prefers the longest form, links each term once, and keeps the text exact", () => {
    const text = "Dry shake, then shake with ice, then shake again";
    const { segments, linked } = findGlossaryMatches(matcher, text);
    expect(joined(segments)).toBe(text);
    expect(termsOf(segments)).toEqual([
      { slug: "dry-shake", text: "Dry shake" },
      { slug: "shake", text: "shake" },
    ]);
    expect([...linked].sort()).toEqual(["dry-shake", "shake"]);
  });

  it("respects word boundaries but treats hyphens as boundaries", () => {
    expect(termsOf(findGlossaryMatches(matcher, "Make a milkshake").segments)).toEqual([]);
    expect(termsOf(findGlossaryMatches(matcher, "Shakes are fun").segments)).toEqual([]);
    expect(termsOf(findGlossaryMatches(matcher, "Then dry-shake it").segments)).toEqual([
      { slug: "dry-shake", text: "dry-shake" },
    ]);
  });

  it("skips slugs already linked and returns the grown set", () => {
    const first = findGlossaryMatches(matcher, "Shake it.");
    const second = findGlossaryMatches(matcher, "Shake again, dry shake too.", first.linked);
    expect(termsOf(second.segments)).toEqual([{ slug: "dry-shake", text: "dry shake" }]);
  });

  it("falls back to a shorter form of an unlinked term at the same position", () => {
    const { segments } = findGlossaryMatches(matcher, "dry shake", new Set(["dry-shake"]));
    expect(termsOf(segments)).toEqual([{ slug: "shake", text: "shake" }]);
    const both = createGlossaryMatcher([term("a", ["dry shake"]), term("b", ["dry"])], "en");
    expect(termsOf(findGlossaryMatches(both, "dry shake", new Set(["a"])).segments)).toEqual([
      { slug: "b", text: "dry" },
    ]);
  });

  it("matches across a no break space and a curly apostrophe, returning the original slice", () => {
    const fr = createGlossaryMatcher([term("zest", ["zeste d'orange"])], "fr");
    const text = "Ajoutez un zeste d’orange.";
    const { segments } = findGlossaryMatches(fr, text);
    expect(joined(segments)).toBe(text);
    expect(termsOf(segments)).toEqual([{ slug: "zest", text: "zeste d’orange" }]);
  });

  it("matches ja, ko, and zh forms as plain substrings", () => {
    const ja = createGlossaryMatcher([term("dry-shake", ["ドライシェイク"])], "ja");
    const text = "氷なしでドライシェイクする。";
    const { segments } = findGlossaryMatches(ja, text);
    expect(joined(segments)).toBe(text);
    expect(termsOf(segments)).toEqual([{ slug: "dry-shake", text: "ドライシェイク" }]);
  });

  it("keeps line breaks and emoji intact around a match", () => {
    const text = "🍸 Step one\nDry shake\n\nStep two";
    const { segments } = findGlossaryMatches(matcher, text);
    expect(joined(segments)).toBe(text);
    expect(termsOf(segments)).toEqual([{ slug: "dry-shake", text: "Dry shake" }]);
  });

  it("treats regex metacharacters in forms literally", () => {
    const odd = createGlossaryMatcher([term("odd", ["a.b"])], "en");
    expect(termsOf(findGlossaryMatches(odd, "axb then a.b").segments)).toEqual([
      { slug: "odd", text: "a.b" },
    ]);
  });

  it("returns the plain text when there are no terms", () => {
    const empty = createGlossaryMatcher([], "en");
    expect(findGlossaryMatches(empty, "Dry shake").segments).toEqual(["Dry shake"]);
    expect(findGlossaryMatches(empty, "").segments).toEqual([]);
  });
});

describe("toGlossaryTerm", () => {
  const valid = {
    slug: "dry-shake",
    name: "Dry shake",
    definition: "Shake without ice.",
    forms: ["dry shake"],
    learn_article: { id: "a1", title: "Shaking", category: "tools" },
  };

  it("maps a valid row", () => {
    expect(toGlossaryTerm(valid)).toEqual({
      slug: "dry-shake",
      name: "Dry shake",
      definition: "Shake without ice.",
      forms: ["dry shake"],
      learnArticle: { id: "a1", title: "Shaking", category: "tools" },
    });
  });

  it("drops a row missing a slug, name, definition, or any form", () => {
    expect(toGlossaryTerm({ ...valid, slug: "" })).toBeNull();
    expect(toGlossaryTerm({ ...valid, name: null })).toBeNull();
    expect(toGlossaryTerm({ ...valid, definition: " " })).toBeNull();
    expect(toGlossaryTerm({ ...valid, forms: [] })).toBeNull();
    expect(toGlossaryTerm({ ...valid, forms: null })).toBeNull();
  });

  it("reads a malformed article as none", () => {
    expect(toGlossaryTerm({ ...valid, learn_article: { id: "a1" } })?.learnArticle).toBeNull();
  });
});

describe("fetchGlossary", () => {
  const clientWith = (rpc: ReturnType<typeof vi.fn>) =>
    ({ rpc }) as unknown as SupabaseClient<Database>;

  it("returns valid rows and drops malformed ones alone", async () => {
    const rpc = vi.fn().mockResolvedValue({
      data: [
        {
          slug: "dry-shake",
          name: "Dry shake",
          definition: "d",
          forms: ["dry shake"],
          learn_article: null,
        },
        { slug: "bad", name: "Bad", definition: "d", forms: [], learn_article: null },
      ],
      error: null,
    });
    const result = await fetchGlossary(clientWith(rpc), "en");
    expect(rpc).toHaveBeenCalledWith("fetch_glossary", { p_locale: "en" });
    expect(result.ok && result.value.map((t) => t.slug)).toEqual(["dry-shake"]);
  });

  it("returns an error result instead of throwing", async () => {
    const failing = vi.fn().mockResolvedValue({ data: null, error: { message: "boom" } });
    expect((await fetchGlossary(clientWith(failing), "en")).ok).toBe(false);
    const throwing = vi.fn().mockRejectedValue(new Error("offline"));
    expect((await fetchGlossary(clientWith(throwing), "en")).ok).toBe(false);
  });
});

describe("Learn and Read more rules", () => {
  const withArticle = (slug: string, id: string, category: string): GlossaryTerm => ({
    ...term(slug, [slug]),
    learnArticle: { id, title: `${slug} article`, category },
  });

  it("removes a term whose Read more is the article being read (AC-7)", () => {
    const terms = [withArticle("muddle", "a1", "tools"), withArticle("stir", "a2", "tools")];
    expect(withoutGlossaryArticle(terms, "a1").map((t) => t.slug)).toEqual(["stir"]);
    expect(withoutGlossaryArticle([term("shake", ["shake"])], "a1")).toHaveLength(1);
  });

  it("shows Read more only with an article, hiding spirits, wine, beer in mocktails only mode (AC-6)", () => {
    const tools = withArticle("muddle", "a1", "tools");
    const spirits = withArticle("proof", "a2", "spirits");
    expect(glossaryReadMoreArticle(term("shake", ["shake"]), false)).toBeNull();
    expect(glossaryReadMoreArticle(tools, true)?.id).toBe("a1");
    expect(glossaryReadMoreArticle(spirits, false)?.id).toBe("a2");
    expect(glossaryReadMoreArticle(spirits, true)).toBeNull();
  });
});
