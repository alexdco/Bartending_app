import { findGlossaryMatches, type GlossaryMatcher } from "@bartendingapp/shared";

/** The token type a term becomes; the Learn screen's render rules map it. */
export const GLOSSARY_TERM_TOKEN = "glossary_term";

/** The parts of a markdown-it token this rule reads and writes. */
export interface GlossaryToken {
  type: string;
  content: string;
  level: number;
  attrs: [string, string][] | null;
  children: GlossaryToken[] | null;
}

/** Makes a new token (markdown-it's `state.Token`); a term token carries its slug in `attrs`. */
export type MakeGlossaryToken = (
  type: string,
  content: string,
  level: number,
  slug?: string,
) => GlossaryToken;

interface Split {
  readonly tokens: readonly GlossaryToken[];
  readonly linked: ReadonlySet<string>;
  readonly linkDepth: number;
}

/**
 * One paragraph's inline tokens with each term split out at its first
 * occurrence (spec 0084 AC-7). Text inside a link (`link_open` to
 * `link_close`) stays plain and uses up nothing; code and images are not
 * text tokens, so they never match.
 */
export function splitGlossaryInline(
  children: readonly GlossaryToken[],
  matcher: GlossaryMatcher,
  linked: ReadonlySet<string>,
  makeToken: MakeGlossaryToken,
): { readonly tokens: readonly GlossaryToken[]; readonly linked: ReadonlySet<string> } {
  const result = children.reduce<Split>(
    (acc, token) => {
      if (token.type === "link_open") {
        return { ...acc, tokens: [...acc.tokens, token], linkDepth: acc.linkDepth + 1 };
      }
      if (token.type === "link_close") {
        return {
          ...acc,
          tokens: [...acc.tokens, token],
          linkDepth: Math.max(0, acc.linkDepth - 1),
        };
      }
      if (token.type !== "text" || acc.linkDepth > 0) {
        return { ...acc, tokens: [...acc.tokens, token] };
      }
      const found = findGlossaryMatches(matcher, token.content, acc.linked);
      if (found.segments.every((segment) => typeof segment === "string")) {
        return { ...acc, tokens: [...acc.tokens, token] };
      }
      const split = found.segments.map((segment) => {
        if (typeof segment === "string") {
          return makeToken("text", segment, token.level);
        }
        return makeToken(GLOSSARY_TERM_TOKEN, segment.text, token.level, segment.slug);
      });
      return { ...acc, tokens: [...acc.tokens, ...split], linked: found.linked };
    },
    { tokens: [], linked, linkDepth: 0 },
  );
  return { tokens: result.tokens, linked: result.linked };
}

/**
 * Every paragraph's inline tokens, in document order, with `linked` threaded
 * through so each term links once per article. List item text sits in a
 * paragraph too; headings and table cells do not, so they never link.
 * Returns the new children per token index; the input is not changed.
 */
export function glossaryInlineReplacements(
  tokens: readonly GlossaryToken[],
  matcher: GlossaryMatcher,
  makeToken: MakeGlossaryToken,
): ReadonlyMap<number, readonly GlossaryToken[]> {
  return tokens.reduce<{
    readonly replacements: ReadonlyMap<number, readonly GlossaryToken[]>;
    readonly linked: ReadonlySet<string>;
  }>(
    (acc, token, index) => {
      const inParagraph = tokens[index - 1]?.type === "paragraph_open";
      if (token.type !== "inline" || !inParagraph || !token.children) return acc;
      const split = splitGlossaryInline(token.children, matcher, acc.linked, makeToken);
      return {
        replacements: new Map([...acc.replacements, [index, split.tokens]]),
        linked: split.linked,
      };
    },
    { replacements: new Map(), linked: new Set() },
  ).replacements;
}

interface CoreState {
  tokens: GlossaryToken[];
  Token: new (type: string, tag: string, nesting: number) => GlossaryToken;
}

interface CoreRuler {
  core: { ruler: { push: (name: string, rule: (state: CoreState) => void) => void } };
}

/**
 * The markdown-it plugin: `MarkdownIt().use(markdownItGlossary(matcher))`.
 * Writing the new children back into the parse state is the one side effect,
 * the boundary markdown-it's plugin API requires.
 */
export const markdownItGlossary =
  (matcher: GlossaryMatcher) =>
  (md: CoreRuler): void => {
    md.core.ruler.push("glossary", (state) => {
      const makeToken: MakeGlossaryToken = (type, content, level, slug) => {
        const token = new state.Token(type, "", 0);
        token.content = content;
        token.level = level;
        token.attrs = slug === undefined ? null : [["slug", slug]];
        return token;
      };
      glossaryInlineReplacements(state.tokens, matcher, makeToken).forEach((children, index) => {
        const token = state.tokens[index];
        if (token) token.children = [...children];
      });
    });
  };
