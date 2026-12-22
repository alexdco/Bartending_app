import { useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import {
  AccessibilityInfo,
  PanResponder,
  Pressable,
  ScrollView,
  StyleSheet,
  View,
} from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { useKeepAwake } from "expo-keep-awake";
import { useRouter } from "expo-router";
import { SymbolView } from "expo-symbols";
import { useTranslation } from "react-i18next";
import {
  buildGuidedChecklist,
  buildGuidedModeCompletedEvent,
  buildGuidedModeOpenedEvent,
  buildGuidedTimerStartedEvent,
  guidedHasUnitToggle,
  guidedModeKind,
  guidedSecondsTaken,
  guidedShowsChecklistHint,
  guidedTimerStep,
  resolveGuidedResume,
  type ConvertibleUnit,
  type GuidedParams,
  type GuidedResumeOutcome,
} from "@bartendingapp/shared";

import { track } from "@/analytics/posthog-client";
import { useSession } from "@/auth/use-session";
import { Button } from "@/components/button";
import { Text } from "@/components/text";
import { Radii, Spacing } from "@/constants/theme";
import { useTheme } from "@/hooks/use-theme";
import { useActiveLocale } from "@/i18n";
import { MocktailsUnavailable } from "@/mocktails/mocktails-unavailable";
import { newEntryForToday, useLogMake } from "@/recipe-journal/use-recipe-journal";
import { MocktailHeader } from "@/recipes/mocktail-controls";
import { clearGuidedResume, loadGuidedResume, saveGuidedResume } from "./guided-resume-storage";
import {
  GUIDED_TARGET,
  GuidedChecklist,
  GuidedFinish,
  GuidedStepView,
  GuidedTimerControl,
  GuidedTimerPill,
  type GuidedLogState,
} from "./guided-views";
import { useGuidedPlan } from "./use-guided-plan";
import type { GuidedLoad, GuidedReady } from "./use-guided-recipe";
import { useGuidedText } from "./use-guided-text";
import { useGuidedTimer } from "./use-guided-timer";

/** Its own tag, so no other screen's keep awake is touched (AC-11). */
const KEEP_AWAKE_TAG = "guided-mode";
/** A swipe that starts this close to the left edge is the stack's back gesture (AC-7). */
const EDGE_ZONE = 24;
/** How far a horizontal move must go before it counts as a swipe. */
const SWIPE_CLAIM = 16;
const SWIPE_DISTANCE = 56;

/** Where Close, "Back to …", and the not found action go for one kind of session. */
export interface GuidedWayBack {
  /** Where Close goes when there is no screen to go back to (AC-3). */
  readonly fallback: () => void;
  /** The finish screen's way back (AC-13), also the not found action (AC-15). */
  readonly backLabel: string;
  readonly notFoundLabel: string;
}

export interface GuidedModeScreenProps {
  readonly load: GuidedLoad;
  /** The resume key's id (AC-12): the catalog recipe id, or the submission id. */
  readonly resumeId: string;
  readonly params: GuidedParams;
  readonly wayBack: GuidedWayBack;
}

/**
 * Guided make it mode (spec 0103) on mobile, as a full screen stack screen
 * over the tabs (AC-3). Screen 0 is the checklist, then one step per screen,
 * then the finish screen; all of it works offline once loaded except Log it
 * (AC-15). The screen is kept awake the whole time it is open (AC-11).
 */
export function GuidedModeScreen({ load, resumeId, params, wayBack }: GuidedModeScreenProps) {
  const { t } = useTranslation();
  const theme = useTheme();
  const router = useRouter();
  useKeepAwake(KEEP_AWAKE_TAG);

  // Back to where it was opened; else the fallback (AC-3). Hardware back and
  // the edge swipe pop the stack the same way.
  const close = () => {
    if (router.canGoBack()) router.back();
    else wayBack.fallback();
  };

  if (load.status === "unavailable") {
    return <MocktailsUnavailable />;
  }

  return (
    <SafeAreaView style={[styles.container, { backgroundColor: theme.bg }]}>
      <View style={[styles.header, { borderBottomColor: theme.borderSubtle }]}>
        <Text variant="label" muted numberOfLines={1} style={styles.title}>
          {load.status === "ready" ? load.name : t("guidedMode.pageTitle")}
        </Text>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={t("guidedMode.close")}
          onPress={close}
          style={styles.close}
        >
          <SymbolView
            name={{ ios: "xmark", android: "close", web: "close" }}
            size={24}
            tintColor={theme.text}
          />
        </Pressable>
      </View>

      {load.status === "ready" ? (
        <GuidedResumeGate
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
            <View style={styles.message}>
              <Text variant="heading" accessibilityRole="header">
                {t("guidedMode.notFound")}
              </Text>
              <Button onPress={wayBack.fallback} style={styles.target}>
                {wayBack.notFoundLabel}
              </Button>
            </View>
          )}
          {load.status === "error" && (
            <View style={styles.message}>
              <Text variant="heading" accessibilityRole="header" accessibilityLiveRegion="polite">
                {t("guidedMode.loadFailed")}
              </Text>
              <Button onPress={load.retry} style={styles.target}>
                {t("guidedMode.retry")}
              </Button>
            </View>
          )}
        </GuidedBody>
      )}
    </SafeAreaView>
  );
}

function GuidedBody({ children }: { readonly children: ReactNode }) {
  return <ScrollView contentContainerStyle={styles.body}>{children}</ScrollView>;
}

/** AC-15: a skeleton of the checklist while the recipe (or the saved place) loads. */
function ChecklistSkeleton() {
  const { t } = useTranslation();
  const theme = useTheme();
  return (
    <View style={styles.message} accessible accessibilityLabel={t("guidedMode.loading")}>
      <View style={[styles.skeletonTitle, { backgroundColor: theme.surfaceControl }]} />
      {[0, 1, 2, 3].map((row) => (
        <View key={row} style={[styles.skeletonRow, { backgroundColor: theme.surfaceControl }]} />
      ))}
    </View>
  );
}

interface GuidedSessionProps {
  readonly load: GuidedReady;
  readonly resumeId: string;
  readonly params: GuidedParams;
  readonly backLabel: string;
  readonly onClose: () => void;
}

/** Reads the saved place once, on open, before the session starts (AC-12). */
function GuidedResumeGate(props: GuidedSessionProps) {
  const { load, resumeId, params } = props;
  const plan = useGuidedPlan(load.source, {
    resumeId,
    mocktail: load.mocktail !== null,
    servings: params.servings,
    picks: load.picks,
  });
  const [outcome, setOutcome] = useState<GuidedResumeOutcome | null>(null);
  const { resumeKey, fingerprint, steps } = plan;
  const opened = outcome !== null;

  useEffect(() => {
    if (opened) return;
    let cancelled = false;
    void loadGuidedResume(resumeKey).then((entry) => {
      if (!cancelled) setOutcome(resolveGuidedResume(entry, fingerprint, steps.length));
    });
    return () => {
      cancelled = true;
    };
  }, [opened, resumeKey, fingerprint, steps.length]);

  if (outcome === null) {
    return (
      <GuidedBody>
        <ChecklistSkeleton />
      </GuidedBody>
    );
  }
  return <GuidedSession {...props} outcome={outcome} />;
}

/** The place to start from: the saved one when it still matches (AC-12). */
function initialPlace(outcome: GuidedResumeOutcome) {
  return outcome.kind === "resume"
    ? { screen: outcome.stepIndex, checked: new Set(outcome.checked) }
    : { screen: 0, checked: new Set<string>() };
}

/** One guided session over a loaded recipe: checklist → steps → finish. */
function GuidedSession({
  load,
  resumeId,
  params,
  backLabel,
  onClose,
  outcome,
}: GuidedSessionProps & { readonly outcome: GuidedResumeOutcome }) {
  const { t } = useTranslation();
  const theme = useTheme();
  const locale = useActiveLocale();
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
      void clearGuidedResume(resumeKey);
    } else {
      void saveGuidedResume({
        key: resumeKey,
        fingerprint,
        stepIndex: screen,
        checked: [...checked],
      });
    }
  }, [screen, checked, steps.length, resumeKey, fingerprint]);

  // AC-18: moving to a screen announces it; the step announcement holds
  // "Step n of total" and the step text. Opening announces nothing extra.
  const announcedScreen = useRef(screen);
  useEffect(() => {
    if (announcedScreen.current === screen) return;
    announcedScreen.current = screen;
    const shown = screen >= 1 && screen <= steps.length ? steps[screen - 1] : undefined;
    const announcement = shown
      ? `${t("guidedMode.stepOf", { step: shown.index, total: steps.length })}. ${shown.text}`
      : screen === 0
        ? t("guidedMode.getReady")
        : `${t("guidedMode.readyToServe")}. ${name}`;
    AccessibilityInfo.announceForAccessibility(announcement);
  }, [screen, steps, name, t]);

  // AC-10: a polite announcement at zero, wherever you are.
  const timerDone = timer.state.status === "done";
  useEffect(() => {
    if (timerDone)
      AccessibilityInfo.announceForAccessibility(t("guidedMode.timerDoneAnnouncement"));
  }, [timerDone, t]);

  // Each screen starts at its top.
  const scrollRef = useRef<ScrollView>(null);
  useEffect(() => {
    scrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [screen]);

  const stepCount = steps.length;
  const { dismissDoneAlert } = timer;
  const goTo = (next: number) => {
    dismissDoneAlert();
    setChangedNote(false);
    setScreen(Math.max(0, Math.min(next, stepCount + 1)));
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
          ? t("recipeJournal.logLimit", { drink: name })
          : t("recipeJournal.logFailed", { drink: name }),
      });
    logMake.mutate(newEntryForToday(), {
      onSuccess: (result) => {
        if (result.ok) setLogState({ kind: "logged" });
        else fail(result.error === "made_it_limit");
      },
      onError: () => fail(false),
    });
  };

  // AC-7: a horizontal swipe moves between steps, except one starting at the
  // left edge (the stack's back gesture). The finish screen has no swipe.
  // Built from stable setters only, so a timer tick mid swipe keeps the gesture.
  const panResponder = useMemo(() => {
    const move = (delta: 1 | -1) => {
      dismissDoneAlert();
      setChangedNote(false);
      setScreen((current) =>
        current > stepCount || current + delta < 0 ? current : current + delta,
      );
    };
    return PanResponder.create({
      onMoveShouldSetPanResponder: (event, gesture) =>
        gesture.x0 > EDGE_ZONE &&
        Math.abs(gesture.dx) > SWIPE_CLAIM &&
        Math.abs(gesture.dx) > Math.abs(gesture.dy) * 2,
      onPanResponderRelease: (_event, gesture) => {
        if (gesture.dx <= -SWIPE_DISTANCE) move(1);
        else if (gesture.dx >= SWIPE_DISTANCE) move(-1);
      },
    });
  }, [dismissDoneAlert, stepCount]);

  const showHint = guidedShowsChecklistHint({
    unit,
    servings: params.servings,
    mocktail: mocktail !== null,
  });
  const showPill =
    timerStep !== null && !finished && screen !== timerStep.index && timer.state.status !== "idle";

  return (
    <View style={styles.session} {...panResponder.panHandlers}>
      {screen >= 1 && !finished && (
        <View
          style={[styles.progressTrack, { backgroundColor: theme.surfaceControl }]}
          importantForAccessibility="no-hide-descendants"
          accessibilityElementsHidden
        >
          <View
            style={[
              styles.progressFill,
              { backgroundColor: theme.accent, width: `${(screen / steps.length) * 100}%` },
            ]}
          />
        </View>
      )}

      <ScrollView ref={scrollRef} contentContainerStyle={styles.body}>
        {showPill && timerStep && (
          <GuidedTimerPill controls={timer} onJump={() => goTo(timerStep.index)} />
        )}
        {screen === 0 && (
          <GuidedChecklist
            rows={rows}
            checked={checked}
            onToggle={toggle}
            servings={params.servings}
            unit={unit}
            onUnitChange={setUnit}
            showUnitToggle={guidedHasUnitToggle(source.lines)}
            notice={changedNote ? t("guidedMode.recipeChanged") : null}
            banner={mocktail ? <MocktailHeader version={mocktail} /> : null}
          />
        )}
        {step && (
          <GuidedStepView step={step} total={steps.length} showChecklistHint={showHint}>
            {step.timer && <GuidedTimerControl timer={step.timer} controls={timerControls} />}
          </GuidedStepView>
        )}
        {finished && (
          <GuidedFinish
            drinkName={name}
            log={
              logRecipeId === null ? null : { state: logState, ready: session !== null, onLog: log }
            }
            backLabel={backLabel}
            onBack={onClose}
            onStartOver={startOver}
          />
        )}
      </ScrollView>

      {!finished && (
        <View style={[styles.nav, { borderTopColor: theme.borderSubtle }]}>
          {screen > 0 ? (
            <Button variant="secondary" onPress={() => goTo(screen - 1)} style={styles.navButton}>
              {t("guidedMode.back")}
            </Button>
          ) : (
            <View />
          )}
          <Button onPress={() => goTo(screen + 1)} style={styles.navButton}>
            {screen === steps.length ? t("guidedMode.finish") : t("guidedMode.next")}
          </Button>
        </View>
      )}

      {/* AC-10: the full color change at zero; a still color, never a flash. */}
      {timer.doneAlert && (
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`${t("guidedMode.timerDone")}. ${t("guidedMode.timerDoneDismiss")}`}
          onPress={timer.dismissDoneAlert}
          style={[StyleSheet.absoluteFill, styles.doneAlert, { backgroundColor: theme.accent }]}
        >
          <Text variant="display" style={{ color: theme.accentText }}>
            {t("guidedMode.timerDone")}
          </Text>
          <Text variant="body" style={{ color: theme.accentText }}>
            {t("guidedMode.timerDoneDismiss")}
          </Text>
        </Pressable>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  container: {
    flex: 1,
  },
  header: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.two,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.one,
    borderBottomWidth: StyleSheet.hairlineWidth,
  },
  title: {
    flex: 1,
  },
  close: {
    width: GUIDED_TARGET,
    height: GUIDED_TARGET,
    alignItems: "center",
    justifyContent: "center",
  },
  body: {
    gap: Spacing.four,
    padding: Spacing.four,
    paddingBottom: Spacing.six,
  },
  message: {
    gap: Spacing.three,
    alignItems: "flex-start",
  },
  target: {
    minHeight: GUIDED_TARGET,
    minWidth: GUIDED_TARGET,
  },
  skeletonTitle: {
    height: 40,
    width: "50%",
    borderRadius: Radii.medium,
  },
  skeletonRow: {
    height: GUIDED_TARGET,
    alignSelf: "stretch",
    borderRadius: Radii.medium,
  },
  session: {
    flex: 1,
  },
  progressTrack: {
    height: 4,
    width: "100%",
  },
  progressFill: {
    height: "100%",
  },
  nav: {
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
    paddingVertical: Spacing.three,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  navButton: {
    minHeight: GUIDED_TARGET,
    minWidth: 112,
  },
  doneAlert: {
    alignItems: "center",
    justifyContent: "center",
    gap: Spacing.three,
    paddingHorizontal: Spacing.four,
  },
});
