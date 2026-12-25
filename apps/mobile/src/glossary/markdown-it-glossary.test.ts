import { describe, expect, it } from "vitest";
import { createGlossaryMatcher, type GlossaryTerm } from "@bartendingapp/shared";
import {
  GLOSSARY_TERM_TOKEN,
  glossaryInlineReplacements,
  type GlossaryToken,
  type MakeGlossaryToken,
} from "./markdown-it-glossary";

const term = (slug: string, forms: readonly string[]): GlossaryTerm => ({
  slug,
  name: slug,
  definition: `${slug} definition`,
  forms,
  learnArticle: null,
});

const matcher = createGlossaryMatcher(
  [term("muddle", ["muddle"]), term("dry-shake", ["dry shake"])],
  "en",
);

const token = (
  type: string,
  content = "",
  children: GlossaryToken[] | null = null,
): GlossaryToken => ({ type, content, level: 0, attrs: null, children });

const makeToken: MakeGlossaryToken = (type, content, level, slug) => ({
  type,
  content,
  level,
  attrs: slug === undefined ? null : [["slug", slug]],
  children: null,
});

const paragraph = (...inline: GlossaryToken[]) => [
  token("paragraph_open"),
  token("inline", "", inline),
  token("paragraph_close"),
];

/** Every term token in the result, in document order, as `slug:text`. */
const terms = (replacements: ReadonlyMap<number, readonly GlossaryToken[]>) =>
  [...replacements.entries()]
    .sort(([a], [b]) => a - b)
    .flatMap(([, children]) => children)
    .filter((t) => t.type === GLOSSARY_TERM_TOKEN)
    .map((t) => `${t.attrs?.[0]?.[1]}:${t.content}`);

describe("glossaryInlineReplacements (spec 0084 AC-7)", () => {
  it("links each term once per article in document order, bold included", () => {
    const tokens = [
      ...paragraph(token("text", "First "), token("strong_open"), token("text", "muddle it")),
      ...paragraph(token("text", "Muddle again, then dry shake.")),
    ];
    const result = glossaryInlineReplacements(tokens, matcher, makeToken);
    expect(terms(result)).toEqual(["muddle:muddle", "dry-shake:dry shake"]);
    const second = result.get(4) ?? [];
    expect(second.map((t) => t.content).join("")).toBe("Muddle again, then dry shake.");
  });

  it("skips headings and link text, which use up nothing", () => {
    const tokens = [
      token("heading_open"),
      token("inline", "", [token("text", "How to muddle")]),
      token("heading_close"),
      ...paragraph(
        token("link_open"),
        token("text", "muddle guide"),
        token("link_close"),
        token("code_inline", "muddle"),
        token("text", " then muddle"),
      ),
    ];
    const result = glossaryInlineReplacements(tokens, matcher, makeToken);
    expect(terms(result)).toEqual(["muddle:muddle"]);
    const children = result.get(4) ?? [];
    expect(children.map((t) => t.content).join("")).toBe("muddle guidemuddle then muddle");
  });

  it("leaves the input tokens unchanged", () => {
    const inline = [token("text", "muddle")];
    glossaryInlineReplacements(paragraph(...inline), matcher, makeToken);
    expect(inline).toEqual([token("text", "muddle")]);
  });
});
