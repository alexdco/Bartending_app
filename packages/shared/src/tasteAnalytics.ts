import type { AnalyticsEvent } from "./analytics";
import { changedTastes, TASTE_AXES, type TasteAxis, type TasteValues } from "./tasteProfile";

/**
 * Spec 0081 AC-22: the taste discovery events. Every event carries the app
 * and whether mocktails only mode was on. Profile events carry the eight
 * values (taste preferences are not regulated data; spec 0081 security
 * model). `search_sort_changed` already carries `for_you` through
 * `SearchSort`, so it has no builder here.
 */
export const TASTE_EVENT_NAMES = {
  quizCompleted: "taste_quiz_completed",
  profileUpdated: "taste_profile_updated",
  profileReset: "taste_profile_reset",
  quizCardDismissed: "taste_quiz_card_dismissed",
  similarDrinkClicked: "similar_drink_clicked",
} as const;

export type TastePlatform = "web" | "mobile";

export interface TasteEventContext {
  readonly platform: TastePlatform;
  readonly mocktailsOnly: boolean;
}

interface TasteContextProperties {
  platform: TastePlatform;
  mocktails_only: boolean;
}

/** The eight values as flat properties, one per taste, in quiz order. */
export type TasteValueProperties = Record<TasteAxis, number>;

export type TasteQuizCompletedProperties = TasteContextProperties & TasteValueProperties;

export type TasteProfileUpdatedProperties = TasteContextProperties &
  TasteValueProperties & {
    /** The tastes that differ from the last saved row, in quiz order. */
    changed_tastes: TasteAxis[];
  };

export type TasteProfileResetProperties = TasteContextProperties;

export type TasteQuizCardDismissedProperties = TasteContextProperties;

export type SimilarDrinkClickedProperties = TasteContextProperties & {
  from_recipe_id: string;
  to_recipe_id: string;
  /** 1 based position in the Similar drinks row. */
  position: number;
};

function contextProperties({ platform, mocktailsOnly }: TasteEventContext): TasteContextProperties {
  return { platform, mocktails_only: mocktailsOnly };
}

function valueProperties(values: TasteValues): TasteValueProperties {
  return Object.fromEntries(TASTE_AXES.map((axis) => [axis, values[axis]])) as TasteValueProperties;
}

/** `taste_quiz_completed`, on the first save ("Save my tastes"). */
export function buildTasteQuizCompletedEvent(
  values: TasteValues,
  context: TasteEventContext,
): AnalyticsEvent<TasteQuizCompletedProperties> {
  return {
    name: TASTE_EVENT_NAMES.quizCompleted,
    properties: { ...contextProperties(context), ...valueProperties(values) },
  };
}

/**
 * `taste_profile_updated` for one settled autosave: the saved values and the
 * tastes that changed since the last saved row. Null when nothing changed, so
 * a save that lands on the same values sends nothing.
 */
export function tasteProfileUpdatedEventFor(
  previous: TasteValues,
  saved: TasteValues,
  context: TasteEventContext,
): AnalyticsEvent<TasteProfileUpdatedProperties> | null {
  const changed = changedTastes(previous, saved);
  if (changed.length === 0) return null;
  return {
    name: TASTE_EVENT_NAMES.profileUpdated,
    properties: {
      ...contextProperties(context),
      ...valueProperties(saved),
      changed_tastes: [...changed],
    },
  };
}

/** `taste_profile_reset`, after the row is deleted. */
export function buildTasteProfileResetEvent(
  context: TasteEventContext,
): AnalyticsEvent<TasteProfileResetProperties> {
  return { name: TASTE_EVENT_NAMES.profileReset, properties: contextProperties(context) };
}

/** `taste_quiz_card_dismissed`, once per dismissal. */
export function buildTasteQuizCardDismissedEvent(
  context: TasteEventContext,
): AnalyticsEvent<TasteQuizCardDismissedProperties> {
  return { name: TASTE_EVENT_NAMES.quizCardDismissed, properties: contextProperties(context) };
}

/** `similar_drink_clicked`, with the card's 1 based position in the row. */
export function buildSimilarDrinkClickedEvent(
  {
    fromRecipeId,
    toRecipeId,
    position,
  }: { readonly fromRecipeId: string; readonly toRecipeId: string; readonly position: number },
  context: TasteEventContext,
): AnalyticsEvent<SimilarDrinkClickedProperties> {
  return {
    name: TASTE_EVENT_NAMES.similarDrinkClicked,
    properties: {
      ...contextProperties(context),
      from_recipe_id: fromRecipeId,
      to_recipe_id: toRecipeId,
      position,
    },
  };
}
