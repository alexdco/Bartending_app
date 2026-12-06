"use client";

import { Fragment, useId, useMemo, useState, type KeyboardEvent } from "react";
import { useTranslations } from "next-intl";
import { Popover } from "radix-ui";
import {
  createGlossaryMatcher,
  findGlossaryMatches,
  indexGlossaryTerms,
  type GlossaryTerm,
  type Locale,
} from "@bartendingapp/shared";

export type GlossarySurface = "recipe" | "learn";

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
  // Only one popover open at a time (AC-2).
  const [openSlug, setOpenSlug] = useState<string | null>(null);

  if (terms.length === 0) {
    return <>{text}</>;
  }

  return (
    <>
      {segments.map((segment, index) => {
        if (typeof segment === "string") {
          return <Fragment key={index}>{segment}</Fragment>;
        }
        const term = termsBySlug.get(segment.slug);
        return term ? (
          <GlossaryTermPopover
            key={index}
            term={term}
            text={segment.text}
            surface={surface}
            open={openSlug === term.slug}
            onOpenChange={(open) => setOpenSlug(open ? term.slug : null)}
          />
        ) : (
          <Fragment key={index}>{segment.text}</Fragment>
        );
      })}
    </>
  );
}

interface GlossaryTermPopoverProps {
  readonly term: GlossaryTerm;
  /** The original slice of the text, case and spelling kept. */
  readonly text: string;
  readonly surface: GlossarySurface;
  readonly open: boolean;
  readonly onOpenChange: (open: boolean) => void;
}

function GlossaryTermPopover({ term, text, open, onOpenChange }: GlossaryTermPopoverProps) {
  const t = useTranslations("glossary");
  const headingId = useId();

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
          <Popover.Close className="self-end rounded-small text-body-small font-medium text-text underline underline-offset-4 hover:text-accent focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-focus">
            {t("close")}
          </Popover.Close>
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
