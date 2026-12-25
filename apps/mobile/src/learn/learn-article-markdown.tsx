import { useCallback, useMemo, useRef, useState } from "react";
import { Text as RNText, StyleSheet } from "react-native";
import Markdown, { MarkdownIt, type RenderRules } from "react-native-markdown-display";
import { useTranslation } from "react-i18next";
import {
  createGlossaryMatcher,
  GLOSSARY_LEARN_LOCALE,
  indexGlossaryTerms,
  withoutGlossaryArticle,
} from "@bartendingapp/shared";

import { TypeScale } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { focusNode, GlossarySheet, trackGlossaryTermOpened } from "@/glossary/glossary-text";
import { GLOSSARY_TERM_TOKEN, markdownItGlossary } from "@/glossary/markdown-it-glossary";
import { useGlossary } from "@/glossary/use-glossary";

interface LearnArticleMarkdownProps {
  readonly articleId: string;
  readonly markdown: string;
}

/**
 * A Learn article body with technique terms linked at their first occurrence
 * in paragraphs and list items (spec 0084 AC-7). Bodies are English only, so
 * they are matched as `en` (AC-4); a term whose Read more is this article
 * never links here. With no terms (offline first launch, a failed read) the
 * body renders exactly as before (AC-10).
 */
export function LearnArticleMarkdown({ articleId, markdown }: LearnArticleMarkdownProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const allTerms = useGlossary(GLOSSARY_LEARN_LOCALE);
  const terms = useMemo(() => withoutGlossaryArticle(allTerms, articleId), [allTerms, articleId]);
  const termsBySlug = useMemo(() => indexGlossaryTerms(terms), [terms]);
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  // Each term links once per article, so its slug names its span. Focus
  // returns to the span that opened the sheet (AC-2).
  const termRefs = useRef(new Map<string, RNText>());
  const openedFrom = useRef<string | null>(null);

  const markdownit = useMemo(() => {
    const md = MarkdownIt({ typographer: true });
    return terms.length === 0
      ? md
      : md.use(markdownItGlossary(createGlossaryMatcher(terms, GLOSSARY_LEARN_LOCALE)));
  }, [terms]);

  const rules = useMemo<RenderRules>(
    () => ({
      [GLOSSARY_TERM_TOKEN]: (node, _children, _parents, styles, inheritedStyles = {}) => {
        const slug: unknown = node.attributes.slug;
        const term = typeof slug === "string" ? termsBySlug.get(slug) : undefined;
        if (!term) {
          return (
            <RNText key={node.key} style={[inheritedStyles, styles.text]}>
              {node.content}
            </RNText>
          );
        }
        return (
          <RNText
            key={node.key}
            ref={(span) => {
              if (span) termRefs.current.set(term.slug, span);
              else termRefs.current.delete(term.slug);
            }}
            accessibilityRole="button"
            accessibilityHint={t("glossary.termHint", { term: term.name })}
            onPress={() => {
              trackGlossaryTermOpened(term.slug, GLOSSARY_LEARN_LOCALE, "learn");
              openedFrom.current = term.slug;
              setOpenSlug(term.slug);
            }}
            style={[
              inheritedStyles,
              styles.text,
              termStyles.term,
              { textDecorationColor: theme.text },
            ]}
          >
            {node.content}
          </RNText>
        );
      },
    }),
    [termsBySlug, t, theme.text],
  );

  const close = useCallback(() => setOpenSlug(null), []);
  const returnFocus = useCallback(
    () => focusNode(termRefs.current.get(openedFrom.current ?? "") ?? null),
    [],
  );

  return (
    <>
      <Markdown
        markdownit={markdownit}
        rules={rules}
        style={{
          body: { color: theme.text, fontSize: TypeScale.body.size },
          heading2: { color: theme.text, fontWeight: "600" },
          heading3: { color: theme.text, fontWeight: "600" },
          link: { color: theme.accent },
        }}
      >
        {markdown}
      </Markdown>
      <GlossarySheet
        term={openSlug === null ? null : (termsBySlug.get(openSlug) ?? null)}
        surface="learn"
        onClose={close}
        onClosed={returnFocus}
      />
    </>
  );
}

const termStyles = StyleSheet.create({
  term: {
    textDecorationLine: "underline",
    // Dotted on iOS; Android draws only a solid underline (AC-1).
    textDecorationStyle: "dotted",
  },
});
