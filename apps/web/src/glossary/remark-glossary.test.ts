import { describe, expect, it } from "vitest";
import type { Nodes, Paragraph, PhrasingContent, Root } from "mdast";
import { createGlossaryMatcher, type GlossaryTerm } from "@bartendingapp/shared";
import { createElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import { GLOSSARY_TERM_ELEMENT, markGlossaryTerms, remarkGlossary } from "./remark-glossary";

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

const text = (value: string) => ({ type: "text" as const, value });
const paragraph = (...children: PhrasingContent[]): Paragraph => ({ type: "paragraph", children });

/** Every marked term in document order, as `slug:text`. */
const marked = (node: Nodes): readonly string[] => {
  const own =
    node.type === "text" && node.data && "hName" in node.data
      ? [
          `${String((node.data as { hProperties: { dataSlug: string } }).hProperties.dataSlug)}:${node.value}`,
        ]
      : [];
  const children = "children" in node ? (node.children as readonly Nodes[]).flatMap(marked) : [];
  return [...own, ...children];
};

/** All text values joined, to prove the text itself never changes. */
const allText = (node: Nodes): string =>
  node.type === "text"
    ? node.value
    : "children" in node
      ? (node.children as readonly Nodes[]).map(allText).join("")
      : "";

describe("markGlossaryTerms (spec 0084 AC-7)", () => {
  it("links each term once per article, in document order, across paragraphs and emphasis", () => {
    const tree: Root = {
      type: "root",
      children: [
        paragraph(text("First "), {
          type: "strong",
          children: [text("muddle the mint")],
        }),
        paragraph(text("Then muddle again, then dry shake.")),
      ],
    };
    const result = markGlossaryTerms(tree, matcher);
    expect(marked(result)).toEqual(["muddle:muddle", "dry-shake:dry shake"]);
    expect(allText(result)).toBe(allText(tree));
  });

  it("skips headings, links, code, and tables, which use up nothing", () => {
    const tree: Root = {
      type: "root",
      children: [
        { type: "heading", depth: 2, children: [text("How to muddle")] },
        paragraph({ type: "link", url: "/x", children: [text("muddle guide")] }, text(" ")),
        { type: "code", value: "muddle" },
        {
          type: "table",
          children: [
            { type: "tableRow", children: [{ type: "tableCell", children: [text("muddle")] }] },
          ],
        },
        paragraph({ type: "inlineCode", value: "muddle" }, text(" and muddle here")),
      ],
    };
    expect(marked(markGlossaryTerms(tree, matcher))).toEqual(["muddle:muddle"]);
  });

  it("links inside list items", () => {
    const tree: Root = {
      type: "root",
      children: [
        {
          type: "list",
          children: [{ type: "listItem", children: [paragraph(text("Dry shake hard"))] }],
        },
      ],
    };
    expect(marked(markGlossaryTerms(tree, matcher))).toEqual(["dry-shake:Dry shake"]);
  });

  it("marks terms with the element the article body maps, leaving the input tree alone", () => {
    const tree: Root = { type: "root", children: [paragraph(text("muddle"))] };
    const result = markGlossaryTerms(tree, matcher);
    const first = (result.children[0] as { children: Nodes[] }).children[0];
    expect(first?.data).toMatchObject({ hName: GLOSSARY_TERM_ELEMENT });
    expect((tree.children[0] as { children: Nodes[] }).children[0]).toEqual(text("muddle"));
  });
});

describe("remarkGlossary inside react-markdown", () => {
  it("renders each marked term through the mapped element and nothing else changes", () => {
    const components = {
      [GLOSSARY_TERM_ELEMENT]: ({ node, children }: { children?: ReactNode } & ExtraProps) =>
        createElement("mark", { "data-slug": String(node?.properties.dataSlug) }, children),
    } as Components;
    const html = renderToStaticMarkup(
      createElement(
        ReactMarkdown,
        { remarkPlugins: [[remarkGlossary, matcher]], components },
        "## Muddle\n\nGently *muddle* the mint, then muddle more.",
      ),
    );
    expect(html).toBe(
      '<h2>Muddle</h2>\n<p>Gently <em><mark data-slug="muddle">muddle</mark></em> the mint, then muddle more.</p>',
    );
  });
});
