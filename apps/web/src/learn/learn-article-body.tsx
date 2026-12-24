import ReactMarkdown, { type Components, type ExtraProps } from "react-markdown";
import type { ReactNode } from "react";
import {
  createGlossaryMatcher,
  GLOSSARY_LEARN_LOCALE,
  indexGlossaryTerms,
  type GlossaryTerm,
} from "@bartendingapp/shared";
import { GlossaryGroup, GlossaryTermButton } from "@/glossary/glossary-text";
import { GLOSSARY_TERM_ELEMENT, remarkGlossary } from "@/glossary/remark-glossary";

interface LearnArticleBodyProps {
  readonly markdown: string;
  /**
   * The terms that may link in this article, the self link already removed
   * (spec 0084 AC-7). Left out, as in the admin preview, the body has no links.
   */
  readonly glossary?: readonly GlossaryTerm[];
}

const bodyClassName = "learn-article-body flex flex-col gap-three text-text";

/**
 * One renderer for the public article page and the admin preview (spec 0069).
 * react-markdown escapes raw HTML by default and no rehype-raw is added, so
 * the preview needs no sanitizer.
 */
export function LearnArticleBody({ markdown, glossary }: LearnArticleBodyProps) {
  if (!glossary || glossary.length === 0) {
    return (
      <div className={bodyClassName}>
        <ReactMarkdown>{markdown}</ReactMarkdown>
      </div>
    );
  }

  const matcher = createGlossaryMatcher(glossary, GLOSSARY_LEARN_LOCALE);
  const termsBySlug = indexGlossaryTerms(glossary);

  const renderTerm = ({ node, children }: { children?: ReactNode } & ExtraProps) => {
    const slug = node?.properties.dataSlug;
    const term = typeof slug === "string" ? termsBySlug.get(slug) : undefined;
    return term && typeof children === "string" ? (
      <GlossaryTermButton
        term={term}
        text={children}
        locale={GLOSSARY_LEARN_LOCALE}
        surface="learn"
      />
    ) : (
      <>{children}</>
    );
  };
  // A custom element name, so it is outside react-markdown's intrinsic map.
  const components = { [GLOSSARY_TERM_ELEMENT]: renderTerm } as Components;

  return (
    <div className={bodyClassName}>
      <GlossaryGroup>
        <ReactMarkdown remarkPlugins={[[remarkGlossary, matcher]]} components={components}>
          {markdown}
        </ReactMarkdown>
      </GlossaryGroup>
    </div>
  );
}
