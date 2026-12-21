"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  buildGuidedChecklist,
  buildGuidedSteps,
  buildRecipeSlugPath,
  guidedHasUnitToggle,
  guidedShowsChecklistHint,
  type ConvertibleUnit,
  type GuidedParams,
  type Locale,
} from "@bartendingapp/shared";
import { Button } from "@/components/button";
import { chooseBack } from "@/components/navigation-history";
import { useNavigationDepth } from "@/components/navigation-history-provider";
import { Text } from "@/components/text";
import { Link, useRouter } from "@/i18n/navigation";
import { useSession } from "@/auth/use-session";
import { MocktailsUnavailable } from "@/mocktails/mocktails-unavailable";
import { newEntryForToday, useLogMake } from "@/recipe-journal/use-recipe-journal";
import { GuidedChecklist, GuidedFinish, GuidedStepView, type GuidedLogState } from "./guided-views";
import { useGuidedRecipe } from "./use-guided-recipe";
import { useGuidedText } from "./use-guided-text";

export interface GuidedModeScreenProps {
  /** The catalog recipe id from the slug; null when the slug holds none. */
  readonly recipeId: string | null;
  /** The slug as requested, for Close before the recipe has loaded. */
  readonly slug: string;
  readonly params: GuidedParams;
}

/** The recipe page with the switches the guided params carried put back (AC-3). */
function recipeFallbackHref(slugPath: string, params: GuidedParams): string {
  const query = new URLSearchParams({
    ...(params.versionId ? { version: params.versionId } : {}),
    ...(params.mocktail ? { mocktail: "1" } : {}),
  }).toString();
  return `/recipes/${slugPath}${query ? `?${query}` : ""}`;
}

function CloseIcon() {
  return (
    <svg width="24" height="24" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M6 6l12 12M18 6L6 18" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
    </svg>
  );
}

/**
 * Guided make it mode (spec 0103) on web: a fixed layer over the whole
 * viewport, above the site header, inside the normal `[locale]` layout
 * (AC-3). Screen 0 is the checklist, then one step per screen, then the
 * finish screen; all of it works offline once loaded except Log it (AC-15).
 */
export function GuidedModeScreen({ recipeId, slug, params }: GuidedModeScreenProps) {
  const t = useTranslations("guidedMode");
  const load = useGuidedRecipe(recipeId);
  const router = useRouter();
  const getDepth = useNavigationDepth();
  const titleId = useId();

  const slugPath =
    load.status === "ready"
      ? buildRecipeSlugPath(load.recipe.id, load.recipe.name, load.recipe.baseName)
      : slug;

  // Back to where it was opened, with its query state; else the recipe page (AC-3).
  const close = () => {
    const action = chooseBack(getDepth(), recipeFallbackHref(slugPath, params));
    if (action.kind === "back") router.back();
    else router.replace(action.href);
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-[60] flex flex-col bg-bg text-text"
    >
      <header className="flex items-center justify-between gap-two border-b border-border-subtle px-four py-two">
        <Text variant="label" muted id={titleId} className="truncate">
          {load.status === "ready" ? load.recipe.name : t("pageTitle")}
        </Text>
        <button
          type="button"
          onClick={close}
          aria-label={t("close")}
          className="flex size-12 shrink-0 items-center justify-center rounded-medium text-text hover:bg-surface-selected"
        >
          <CloseIcon />
        </button>
      </header>

      {load.status === "ready" ? (
        <GuidedSession load={load} params={params} onClose={close} />
      ) : (
        <GuidedBody>
          {load.status === "loading" && <ChecklistSkeleton />}
          {load.status === "not_found" && (
            <div className="flex flex-col gap-three">
              <Text variant="heading" as="h1">
                {t("notFound")}
              </Text>
              <Link href="/search" className="underline">
                <Text variant="label" as="span">
                  {t("notFoundLink")}
                </Text>
              </Link>
            </div>
          )}
          {load.status === "unavailable" && <MocktailsUnavailable />}
          {load.status === "error" && (
            <div className="flex flex-col items-start gap-three">
              <Text variant="heading" as="h1" role="alert">
                {t("loadFailed")}
              </Text>
              <Button onClick={load.retry} className="min-h-12">
                {t("retry")}
              </Button>
            </div>
          )}
        </GuidedBody>
      )}
    </div>
  );
}

function GuidedBody({ children }: { readonly children: ReactNode }) {
  return (
    <div className="flex-1 overflow-y-auto">
      <div className="mx-auto flex w-full max-w-2xl flex-col gap-four px-four py-five">
        {children}
      </div>
    </div>
  );
}

/** AC-15: a skeleton of the checklist while the recipe loads. */
function ChecklistSkeleton() {
  const t = useTranslations("guidedMode");
  return (
    <div className="flex flex-col gap-four" role="status">
      <span className="sr-only">{t("loading")}</span>
      <div className="h-10 w-1/2 animate-pulse rounded-medium bg-surface-control motion-reduce:animate-none" />
      {[0, 1, 2, 3].map((row) => (
        <div
          key={row}
          className="h-12 animate-pulse rounded-medium bg-surface-control motion-reduce:animate-none"
        />
      ))}
    </div>
  );
}

interface GuidedSessionProps {
  readonly load: Extract<ReturnType<typeof useGuidedRecipe>, { status: "ready" }>;
  readonly params: GuidedParams;
  readonly onClose: () => void;
}

/** One guided session over a loaded recipe: checklist → steps → finish. */
function GuidedSession({ load, params, onClose }: GuidedSessionProps) {
  const t = useTranslations("guidedMode");
  const tJournal = useTranslations("recipeJournal");
  const locale = useLocale() as Locale;
  const { recipe, source } = load;
  const text = useGuidedText();
  const { session } = useSession();
  const logMake = useLogMake(recipe.id, "guided_mode");

  const [screen, setScreen] = useState(0);
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => new Set());
  const [unit, setUnit] = useState<ConvertibleUnit>(params.unit);
  const [logState, setLogState] = useState<GuidedLogState>({ kind: "idle" });

  const steps = useMemo(() => buildGuidedSteps(source, text.composed), [source, text.composed]);
  const rows = useMemo(
    () =>
      buildGuidedChecklist(source.lines, source.glass, {
        unit,
        servings: params.servings,
        locale,
        formatCount: text.formatCount,
      }),
    [source, unit, params.servings, locale, text.formatCount],
  );

  const finished = screen > steps.length;
  const step = screen >= 1 && !finished ? steps[screen - 1] : undefined;

  // AC-18: moving to a screen moves focus to its heading.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, [screen]);

  const toggle = (key: string) =>
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const startOver = () => {
    setScreen(0);
    setChecked(new Set());
    setLogState({ kind: "idle" });
  };

  const log = () => {
    setLogState({ kind: "logging" });
    const fail = (limit: boolean) =>
      setLogState({
        kind: "failed",
        message: limit
          ? tJournal("logLimit", { drink: recipe.name })
          : tJournal("logFailed", { drink: recipe.name }),
      });
    logMake.mutate(newEntryForToday(), {
      onSuccess: (result) => {
        if (result.ok) setLogState({ kind: "logged" });
        else fail(result.error === "made_it_limit");
      },
      onError: () => fail(false),
    });
  };

  const showHint = guidedShowsChecklistHint({
    unit,
    servings: params.servings,
    mocktail: false,
  });

  return (
    <>
      {screen >= 1 && !finished && (
        <div className="h-1 w-full bg-surface-control" aria-hidden="true">
          <div
            className="h-full bg-accent transition-[width] motion-reduce:transition-none"
            style={{ width: `${(screen / steps.length) * 100}%` }}
          />
        </div>
      )}

      <GuidedBody>
        {screen === 0 && (
          <GuidedChecklist
            ref={headingRef}
            rows={rows}
            checked={checked}
            onToggle={toggle}
            servings={params.servings}
            unit={unit}
            onUnitChange={setUnit}
            showUnitToggle={guidedHasUnitToggle(source.lines)}
          />
        )}
        {step && (
          <GuidedStepView
            ref={headingRef}
            step={step}
            total={steps.length}
            showChecklistHint={showHint}
          />
        )}
        {finished && (
          <GuidedFinish
            ref={headingRef}
            drinkName={recipe.name}
            log={{ state: logState, ready: session !== null, onLog: log }}
            backLabel={t("backToRecipe")}
            onBack={onClose}
            onStartOver={startOver}
          />
        )}
      </GuidedBody>

      {!finished && (
        <nav className="border-t border-border-subtle bg-bg px-four py-three">
          <div className="mx-auto flex w-full max-w-2xl items-center justify-between gap-three">
            {screen > 0 ? (
              <Button
                variant="secondary"
                onClick={() => setScreen((current) => current - 1)}
                className="min-h-12 min-w-24 text-body"
              >
                {t("back")}
              </Button>
            ) : (
              <span />
            )}
            <Button
              onClick={() => setScreen((current) => current + 1)}
              className="min-h-12 min-w-32 text-body"
            >
              {screen === steps.length ? t("finish") : t("next")}
            </Button>
          </div>
        </nav>
      )}
    </>
  );
}
