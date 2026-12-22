"use client";

import { useEffect, useId, useMemo, useRef, useState, type ReactNode } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  buildGuidedChecklist,
  buildGuidedModeCompletedEvent,
  buildGuidedModeOpenedEvent,
  buildGuidedTimerStartedEvent,
  buildRecipeSlugPath,
  guidedHasUnitToggle,
  guidedModeKind,
  guidedSecondsTaken,
  guidedShowsChecklistHint,
  guidedTimerStep,
  parseGuidedParams,
  resolveGuidedResume,
  type ConvertibleUnit,
  type GuidedParams,
  type GuidedResumeOutcome,
  type Locale,
} from "@bartendingapp/shared";
import { track } from "@/analytics/posthog-client";
import { Button } from "@/components/button";
import { chooseBack } from "@/components/navigation-history";
import { useNavigationDepth } from "@/components/navigation-history-provider";
import { Text } from "@/components/text";
import { useScreenWakeLock } from "@/components/use-screen-wake-lock";
import { Link, useRouter } from "@/i18n/navigation";
import { useSession } from "@/auth/use-session";
import { MocktailsUnavailable } from "@/mocktails/mocktails-unavailable";
import { newEntryForToday, useLogMake } from "@/recipe-journal/use-recipe-journal";
import { MocktailHeader } from "@/recipes/mocktail-controls";
import { clearGuidedResume, loadGuidedResume, saveGuidedResume } from "./guided-resume-storage";
import { GuidedTimerControl, GuidedTimerPill } from "./guided-timer";
import { GuidedChecklist, GuidedFinish, GuidedStepView, type GuidedLogState } from "./guided-views";
import { useGuidedKeys } from "./use-guided-keys";
import { useGuidedPlan } from "./use-guided-plan";
import { useGuidedRecipe, type GuidedLoad, type GuidedReady } from "./use-guided-recipe";
import { useGuidedSubmission } from "./use-guided-submission";
import { useGuidedText } from "./use-guided-text";
import { useGuidedTimer } from "./use-guided-timer";

/** Where Close, "Back to …", and the not found link go for one kind of guided session. */
interface GuidedWayBack {
  /** Where Close goes when there is no page to go back to (AC-3). */
  readonly fallbackHref: string;
  /** The finish screen's way back (AC-13). */
  readonly backLabel: string;
  /** The not found state's link back (AC-15). */
  readonly notFoundHref: string;
  readonly notFoundLabel: string;
}

interface GuidedModeScreenProps {
  readonly load: GuidedLoad;
  /** The resume key's id (AC-12): the catalog recipe id, or the submission id. */
  readonly resumeId: string | null;
  readonly params: GuidedParams;
  readonly wayBack: GuidedWayBack;
}

export interface RecipeGuidedModeProps {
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

/** Guided mode for a catalog recipe, a version of one, or its mocktail (AC-1, AC-14). */
export function RecipeGuidedMode({ recipeId, slug, params }: RecipeGuidedModeProps) {
  const t = useTranslations("guidedMode");
  const load = useGuidedRecipe(recipeId, params);
  const slugPath =
    load.status === "ready" && load.recipe
      ? buildRecipeSlugPath(load.recipe.id, load.recipe.name, load.recipe.baseName)
      : slug;
  return (
    <GuidedModeScreen
      load={load}
      resumeId={recipeId}
      params={params}
      wayBack={{
        fallbackHref: recipeFallbackHref(slugPath, params),
        backLabel: t("backToRecipe"),
        notFoundHref: "/search",
        notFoundLabel: t("notFoundLink"),
      }}
    />
  );
}

/** A submission carries no params: oz, one serving, no version, no mocktail (AC-2). */
const SUBMISSION_PARAMS: GuidedParams = parseGuidedParams({});

/** Guided mode for one of your own pending or rejected submissions (AC-2). */
export function SubmissionGuidedMode({ submissionId }: { readonly submissionId: string }) {
  const t = useTranslations("guidedMode");
  const load = useGuidedSubmission(submissionId);
  return (
    <GuidedModeScreen
      load={load}
      resumeId={submissionId}
      params={SUBMISSION_PARAMS}
      wayBack={{
        fallbackHref: "/my-recipes",
        backLabel: t("backToMyRecipes"),
        notFoundHref: "/my-recipes",
        notFoundLabel: t("backToMyRecipes"),
      }}
    />
  );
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
 * The screen is kept awake the whole time it is open (AC-11).
 */
function GuidedModeScreen({ load, resumeId, params, wayBack }: GuidedModeScreenProps) {
  const t = useTranslations("guidedMode");
  const router = useRouter();
  const getDepth = useNavigationDepth();
  const titleId = useId();
  const wakeLock = useScreenWakeLock(true);

  // Back to where it was opened, with its query state; else the fallback (AC-3).
  const close = () => {
    const action = chooseBack(getDepth(), wayBack.fallbackHref);
    if (action.kind === "back") router.back();
    else router.replace(action.href);
  };

  // Escape while loading or on an error; a ready session handles its own keys.
  useGuidedKeys({
    onNext: null,
    onBack: null,
    onToggleTimer: null,
    onClose: load.status === "ready" ? null : close,
  });

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      className="fixed inset-0 z-[60] flex flex-col bg-bg text-text"
    >
      <header className="border-b border-border-subtle px-four py-two">
        <div className="flex items-center justify-between gap-two">
          <Text variant="label" muted id={titleId} className="truncate">
            {load.status === "ready" ? load.name : t("pageTitle")}
          </Text>
          <button
            type="button"
            onClick={close}
            aria-label={t("close")}
            className="flex size-12 shrink-0 items-center justify-center rounded-medium text-text hover:bg-surface-selected"
          >
            <CloseIcon />
          </button>
        </div>
        {(!wakeLock.isSupported || wakeLock.refused) && (
          <Text variant="bodySmall" muted>
            {t("keepAwakeUnavailable")}
          </Text>
        )}
      </header>

      {load.status === "ready" && resumeId !== null ? (
        <GuidedSession
          load={load}
          resumeId={resumeId}
          params={params}
          backLabel={wayBack.backLabel}
          onClose={close}
        />
      ) : (
        <GuidedBody>
          {load.status === "loading" && <ChecklistSkeleton />}
          {load.status === "not_found" && (
            <div className="flex flex-col gap-three">
              <Text variant="heading" as="h1">
                {t("notFound")}
              </Text>
              <Link href={wayBack.notFoundHref} className="underline">
                <Text variant="label" as="span">
                  {wayBack.notFoundLabel}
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
  readonly load: GuidedReady;
  /** The catalog recipe id from the slug, or the submission id: the resume key's id (AC-12). */
  readonly resumeId: string;
  readonly params: GuidedParams;
  /** "Back to recipe" or "Back to My recipes" on the finish screen (AC-13). */
  readonly backLabel: string;
  readonly onClose: () => void;
}

/** The place to start from: the saved one when it still matches (AC-12). */
function initialPlace(outcome: GuidedResumeOutcome) {
  return outcome.kind === "resume"
    ? { screen: outcome.stepIndex, checked: new Set(outcome.checked) }
    : { screen: 0, checked: new Set<string>() };
}

/** One guided session over a loaded recipe: checklist → steps → finish. */
function GuidedSession({ load, resumeId, params, backLabel, onClose }: GuidedSessionProps) {
  const t = useTranslations("guidedMode");
  const tJournal = useTranslations("recipeJournal");
  const locale = useLocale() as Locale;
  const { source, name, mocktail, picks, logRecipeId } = load;
  const text = useGuidedText();
  const { session } = useSession();
  const logMake = useLogMake(logRecipeId ?? "", "guided_mode");

  const { steps, resumeKey, fingerprint } = useGuidedPlan(source, {
    resumeId,
    mocktail: mocktail !== null,
    servings: params.servings,
    picks,
  });

  // Read once, on open: a matching entry returns to its step and checks (AC-12).
  const [outcome] = useState(() =>
    resolveGuidedResume(loadGuidedResume(resumeKey), fingerprint, steps.length),
  );
  const [screen, setScreen] = useState(() => initialPlace(outcome).screen);
  const [checked, setChecked] = useState<ReadonlySet<string>>(() => initialPlace(outcome).checked);
  const [changedNote, setChangedNote] = useState(outcome.kind === "changed");
  const [unit, setUnit] = useState<ConvertibleUnit>(params.unit);
  const [logState, setLogState] = useState<GuidedLogState>({ kind: "idle" });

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
  const timerStep = guidedTimerStep(steps);
  const timer = useGuidedTimer(timerStep?.timer ?? null);

  // AC-17: opened once per session, completed each time the finish screen
  // shows, timed from when this session first showed a screen.
  const kind = guidedModeKind(source);
  const [startedAt] = useState(() => Date.now());
  const openedSent = useRef(false);
  useEffect(() => {
    if (openedSent.current) return;
    openedSent.current = true;
    const event = buildGuidedModeOpenedEvent({
      kind,
      variant: mocktail === null ? "original" : "mocktail",
      resumed: outcome.kind === "resume",
      step_count: steps.length,
      recipe_id: logRecipeId,
    });
    track(event.name, event.properties);
  }, [kind, mocktail, outcome.kind, steps.length, logRecipeId]);

  const wasFinished = useRef(finished);
  useEffect(() => {
    if (finished && !wasFinished.current) {
      const event = buildGuidedModeCompletedEvent({
        kind,
        step_count: steps.length,
        seconds_taken: guidedSecondsTaken(startedAt, Date.now()),
        recipe_id: logRecipeId,
      });
      track(event.name, event.properties);
    }
    wasFinished.current = finished;
  }, [finished, kind, steps.length, startedAt, logRecipeId]);

  // The big button and the T key: a start from idle is the one tracked moment.
  const timerControls = {
    ...timer,
    toggle: () => {
      if (timer.state.status === "idle" && timerStep?.timer) {
        const event = buildGuidedTimerStartedEvent(timerStep.timer);
        track(event.name, event.properties);
      }
      timer.toggle();
    },
  };

  // AC-12: saved on every step change and check; Finish deletes it. The
  // first run is the open itself, which saves nothing.
  const opened = useRef(false);
  useEffect(() => {
    if (!opened.current) {
      opened.current = true;
      return;
    }
    if (screen > steps.length) {
      clearGuidedResume(resumeKey);
    } else {
      saveGuidedResume({ key: resumeKey, fingerprint, stepIndex: screen, checked: [...checked] });
    }
  }, [screen, checked, steps.length, resumeKey, fingerprint]);

  // AC-18: moving to a screen moves focus to its heading.
  const headingRef = useRef<HTMLHeadingElement>(null);
  useEffect(() => {
    headingRef.current?.focus();
  }, [screen]);

  const goTo = (next: number) => {
    timer.dismissDoneAlert();
    setChangedNote(false);
    setScreen(Math.max(0, Math.min(next, steps.length + 1)));
  };

  const toggle = (key: string) =>
    setChecked((current) => {
      const next = new Set(current);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  const startOver = () => {
    goTo(0);
    setChecked(new Set());
    setLogState({ kind: "idle" });
    timer.reset();
  };

  const log = () => {
    setLogState({ kind: "logging" });
    const fail = (limit: boolean) =>
      setLogState({
        kind: "failed",
        message: limit
          ? tJournal("logLimit", { drink: name })
          : tJournal("logFailed", { drink: name }),
      });
    logMake.mutate(newEntryForToday(), {
      onSuccess: (result) => {
        if (result.ok) setLogState({ kind: "logged" });
        else fail(result.error === "made_it_limit");
      },
      onError: () => fail(false),
    });
  };

  useGuidedKeys({
    onNext: finished ? null : () => goTo(screen + 1),
    onBack: finished || screen === 0 ? null : () => goTo(screen - 1),
    onToggleTimer: step?.timer ? timerControls.toggle : null,
    onClose,
  });

  const showHint = guidedShowsChecklistHint({
    unit,
    servings: params.servings,
    mocktail: mocktail !== null,
  });
  const showPill =
    timerStep !== null && !finished && screen !== timerStep.index && timer.state.status !== "idle";

  return (
    <div className="relative flex min-h-0 flex-1 flex-col">
      {screen >= 1 && !finished && (
        <div className="h-1 w-full bg-surface-control" aria-hidden="true">
          <div
            className="h-full bg-accent transition-[width] motion-reduce:transition-none"
            style={{ width: `${(screen / steps.length) * 100}%` }}
          />
        </div>
      )}

      <GuidedBody>
        {showPill && timerStep && (
          <GuidedTimerPill controls={timer} onJump={() => goTo(timerStep.index)} />
        )}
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
            notice={changedNote ? t("recipeChanged") : null}
            banner={mocktail ? <MocktailHeader version={mocktail} /> : null}
          />
        )}
        {step && (
          <GuidedStepView
            ref={headingRef}
            step={step}
            total={steps.length}
            showChecklistHint={showHint}
          >
            {step.timer && <GuidedTimerControl timer={step.timer} controls={timerControls} />}
          </GuidedStepView>
        )}
        {finished && (
          <GuidedFinish
            ref={headingRef}
            drinkName={name}
            log={
              logRecipeId === null ? null : { state: logState, ready: session !== null, onLog: log }
            }
            backLabel={backLabel}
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
                onClick={() => goTo(screen - 1)}
                className="min-h-12 min-w-24 text-body"
              >
                {t("back")}
              </Button>
            ) : (
              <span />
            )}
            <Button onClick={() => goTo(screen + 1)} className="min-h-12 min-w-32 text-body">
              {screen === steps.length ? t("finish") : t("next")}
            </Button>
          </div>
        </nav>
      )}

      {/* AC-10: a polite announcement at zero, wherever you are. */}
      <div aria-live="polite" className="sr-only">
        {timer.state.status === "done" ? t("timerDoneAnnouncement") : ""}
      </div>

      {/* AC-10: the full color change at zero; still, with no pulse, under reduced motion. */}
      {timer.doneAlert && (
        <button
          type="button"
          onClick={timer.dismissDoneAlert}
          className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-three bg-accent px-four text-accent-text"
        >
          <span className="font-display text-display leading-display font-semibold motion-safe:animate-[pulse_0.8s_ease-in-out_3]">
            {t("timerDone")}
          </span>
          <span className="text-body leading-body">{t("timerDoneDismiss")}</span>
        </button>
      )}
    </div>
  );
}
