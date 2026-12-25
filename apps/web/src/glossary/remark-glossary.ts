import type { Nodes, Root, Text } from "mdast";
import {
  findGlossaryMatches,
  type GlossaryMatcher,
  type GlossarySegment,
} from "@bartendingapp/shared";

/** The element name a term becomes in the rendered tree; `LearnArticleBody` maps it. */
export const GLOSSARY_TERM_ELEMENT = "glossary-term";

/** Text under these never links, and uses up nothing (AC-7). */
const SKIPPED = new Set<string>([
  "heading",
  "link",
  "linkReference",
  "inlineCode",
  "code",
  "image",
  "imageReference",
  "table",
  "html",
  "definition",
]);

/** Text links only when it sits inside one of these, bold and italic included (AC-7). */
const PROSE = new Set<string>(["paragraph", "listItem"]);

interface Walked<T> {
  readonly nodes: readonly T[];
  readonly linked: ReadonlySet<string>;
}

const toNode = (segment: GlossarySegment): Text =>
  typeof segment === "string"
    ? { type: "text", value: segment }
    : {
        type: "text",
        value: segment.text,
        // mdast-util-to-hast turns this into <glossary-term data-slug>…</glossary-term>.
        data: {
          hName: GLOSSARY_TERM_ELEMENT,
          hProperties: { dataSlug: segment.slug },
        },
      };

const walk = (
  node: Nodes,
  inProse: boolean,
  matcher: GlossaryMatcher,
  linked: ReadonlySet<string>,
): Walked<Nodes> => {
  if (SKIPPED.has(node.type)) {
    return { nodes: [node], linked };
  }
  if (node.type === "text") {
    if (!inProse) return { nodes: [node], linked };
    const result = findGlossaryMatches(matcher, node.value, linked);
    return { nodes: result.segments.map(toNode), linked: result.linked };
  }
  if (!("children" in node)) {
    return { nodes: [node], linked };
  }
  const childInProse = inProse || PROSE.has(node.type);
  const walked = (node.children as readonly Nodes[]).reduce<Walked<Nodes>>(
    (acc, child) => {
      const next = walk(child, childInProse, matcher, acc.linked);
      return { nodes: [...acc.nodes, ...next.nodes], linked: next.linked };
    },
    { nodes: [], linked },
  );
  return { nodes: [{ ...node, children: walked.nodes } as Nodes], linked: walked.linked };
};

/**
 * A new tree with each term marked at its first occurrence in document order,
 * only in paragraph and list item text (spec 0084 AC-7). The input tree is
 * left as it was; text values never change, only how they are split.
 */
export function markGlossaryTerms(tree: Root, matcher: GlossaryMatcher): Root {
  const walked = walk(tree, false, matcher, new Set());
  const root = walked.nodes[0];
  return root?.type === "root" ? root : tree;
}

/** The remark plugin: `remarkPlugins={[[remarkGlossary, matcher]]}`. */
export function remarkGlossary(matcher: GlossaryMatcher) {
  return (tree: Root): Root => markGlossaryTerms(tree, matcher);
}
