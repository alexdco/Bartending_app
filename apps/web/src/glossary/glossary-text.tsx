"use client";

import {
  createContext,
  Fragment,
  useContext,
  useId,
  useMemo,
  useState,
  type KeyboardEvent,
  type ReactNode,
} from "react";
import { useLocale, useTranslations } from "next-intl";
import { Popover } from "radix-ui";
import {
  buildGlossaryReadMoreClickedEvent,
  buildGlossaryTermOpenedEvent,
  buildLearnArticleSlugPath,
  createGlossaryMatcher,
  findGlossaryMatches,
  glossaryReadMoreArticle,
  indexGlossaryTerms,
  type GlossarySurface,
  type GlossaryTerm,
  type Locale,
} from "@bartendingapp/shared";
import { useMocktailsOnly } from "@/age-gate/age-gate-store";
import { track } from "@/analytics/posthog-client";
import { Link } from "@/i18n/navigation";

interface OpenTermState {
  readonly openSlug: string | null;
  readonly setOpenSlug: (slug: string | null) => void;
}

const OpenTermContext = createContext<OpenTermState | null>(null);

/**
 * Keeps one popover open at a time across every term inside it (AC-2). Each
 * slug links once per text or article, so the slug names the open term. A
 * Learn article wraps its whole body in one group.
 */
export function GlossaryGroup({ children }: { readonly children: ReactNode }) {
  const [openSlug, setOpenSlug] = useState<string | null>(null);
  const value = useMemo(() => ({ openSlug, setOpenSlug }), [openSlug]);
  return <OpenTermContext.Provider value={value}>{children}</OpenTermContext.Provider>;
}

interface GlossaryTextProps {
  readonly text: string;
  /** No terms (the default everywhere but the recipe and Learn pages) renders the plain text (AC-11). */
  readonly terms?: readonly GlossaryTerm[];
  /** The language the text is written in (AC-4), not the UI locale. */
  readonly locale: Locale;
  readonly surface: GlossarySurface;
}

const NO_TERMS: readonly GlossaryTerm[] = [];

/**
 * Text with each linkable technique term marked at its first occurrence
 * (spec 0084 AC-1). Rendered on the server too, so the terms are in the HTML
 * (AC-8); every other character stays exactly as given.
 */
export function GlossaryText({ text, terms = NO_TERMS, locale, surface }: GlossaryTextProps) {
  const matcher = useMemo(() => createGlossaryMatcher(terms, locale), [terms, locale]);
  const termsBySlug = useMemo(() => indexGlossaryTerms(terms), [terms]);
  const segments = useMemo(() => findGlossaryMatches(matcher, text).segments, [matcher, text]);

  if (terms.length === 0) {
    return <>{text}</>;
  }

  return (
    <GlossaryGroup>
      {segments.map((segment, index) => {
        if (typeof segment === "string") {
          return <Fragment key={index}>{segment}</Fragment>;
        }
        const term = termsBySlug.get(segment.slug);
        return term ? (
          <GlossaryTermButton
            key={index}
            term={term}
            text={segment.text}
            locale={locale}
            surface={surface}
          />
        ) : (
          <Fragment key={index}>{segment.text}</Fragment>
        );
      })}
    </GlossaryGroup>
  );
}

interface GlossaryTermButtonProps {
  readonly term: GlossaryTerm;
  /** The original slice of the text, case and spelling kept. */
  readonly text: string;
  /** The language the text is written in (AC-4), sent with the opened event. */
  readonly locale: Locale;
  readonly surface: GlossarySurface;
}

/**
 * One term and its popover (AC-2). Inside a `GlossaryGroup` it shares the
 * group's open term; on its own it keeps its own open state.
 */
export function GlossaryTermButton({ term, text, locale, surface }: GlossaryTermButtonProps) {
  const t = useTranslations("glossary");
  const uiLocale = useLocale();
  const headingId = useId();
  const group = useContext(OpenTermContext);
  const [ownOpen, setOwnOpen] = useState(false);
  const open = group ? group.openSlug === term.slug : ownOpen;
  const onOpenChange = (next: boolean) => {
    // AC-14: every open (click, Enter, or Space) sends the event; closing does not.
    if (next && !open) {
      const event = buildGlossaryTermOpenedEvent({ term_slug: term.slug, locale, surface });
      track(event.name, event.properties);
    }
    if (group) {
      group.setOpenSlug(next ? term.slug : null);
    } else {
      setOwnOpen(next);
    }
  };

  // Decided here on the client, so cached HTML never depends on the mode (AC-6).
  const mocktailsOnly = useMocktailsOnly();
  const readMore = glossaryReadMoreArticle(term, mocktailsOnly);

  // A span, not a <button>: browsers lay a button out as an inline block, so
  // a multi word term could never wrap at a line end like plain text (AC-15).
  // Role, tab stop, and Enter or Space give it a button's behavior.
  const onKeyDown = (event: KeyboardEvent<HTMLSpanElement>) => {
    if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      onOpenChange(!open);
    }
  };

  return (
    <Popover.Root open={open} onOpenChange={onOpenChange}>
      <Popover.Trigger asChild>
        <span
          role="button"
          tabIndex={0}
          aria-haspopup="dialog"
          aria-expanded={open}
          onKeyDown={onKeyDown}
          className="cursor-pointer rounded-small underline decoration-dotted decoration-from-font underline-offset-4 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus print:no-underline"
        >
          {text}
        </span>
      </Popover.Trigger>
      <Popover.Portal>
        <Popover.Content
          align="start"
          sideOffset={8}
          collisionPadding={16}
          aria-labelledby={headingId}
          className="z-50 flex w-72 max-w-[calc(100vw-2rem)] flex-col gap-two rounded-medium border border-border bg-surface p-three text-text shadow-lg focus-visible:outline-none print:hidden"
        >
          <h3
            id={headingId}
            className="font-display text-subheading font-medium leading-subheading"
          >
            {term.name}
          </h3>
          <p className="font-body text-body-small leading-body-small">{term.definition}</p>
          <div className="flex items-center justify-between gap-two">
            {readMore ? (
              <Link
                href={`/learn/${readMore.category}/${buildLearnArticleSlugPath(readMore.id, readMore.title)}`}
                onClick={() => {
                  const event = buildGlossaryReadMoreClickedEvent({
                    term_slug: term.slug,
                    surface,
                  });
                  track(event.name, event.properties);
                  onOpenChange(false);
                }}
                className="rounded-small text-body-small font-medium text-accent underline underline-offset-4 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus"
              >
                {t("readMore")}
                {/* Learn is English only, so say so in any other UI locale (AC-6). */}
                {uiLocale !== "en" ? ` ${t("inEnglish")}` : null}
              </Link>
            ) : (
              <span />
            )}
            <Popover.Close className="rounded-small text-body-small font-medium text-text underline underline-offset-4 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
              {t("close")}
            </Popover.Close>
          </div>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
