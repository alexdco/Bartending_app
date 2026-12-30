// Spec 0111: the recipe page's home swap rows and its analytics dedupe, once
// for both apps. Pure: the apps hold the state and send the events.
import {
  buildHomeSwapsOpenedEvent,
  homeSwapsShownEventFor,
  type AnalyticsEvent,
  type HomeSwapsOpenedProperties,
  type HomeSwapsShownProperties,
} from "./analytics";
import { mocktailLineKey, type MocktailLine, type MocktailVersion } from "./mocktailVersion";
import type { RecipeIngredientDetail } from "./recipes";
import {
  homeSwapDisplay,
  homeSwapPantryState,
  pickHomeSwaps,
  type HomeSwapDisplay,
  type PickedHomeSwap,
} from "./substitutes";

/** One recipe line as the ingredient list renders it. */
export interface HomeSwapRow {
  /** The mocktail line while the switch is on, else the original line. */
  readonly line: RecipeIngredientDetail;
  readonly mocktail: MocktailLine | null;
  readonly swapDisplay: HomeSwapDisplay;
  readonly swaps: readonly PickedHomeSwap[];
}

export interface HomeSwapRowsInput {
  readonly ingredients: readonly RecipeIngredientDetail[];
  /** The mocktail version while the switch is on (spec 0076); null shows the original. */
  readonly mocktail: MocktailVersion | null;
  /** The same pantry query the line's "In pantry" button reads (AC-2, AC-5). */
  readonly pantry: {
    readonly items: readonly { readonly ingredientId: string }[] | undefined;
    readonly isError: boolean;
  };
  /** `alcoholic_status = 'non_alcoholic'` (AC-3). */
  readonly alcoholFree: boolean;
  /** False where no home swaps belong: print copies, version pages (AC-7). */
  readonly homeSwaps: boolean;
  /** A recipe version is shown (specs 0083, 0097): its lines get no swaps (AC-7). */
  readonly isVersion: boolean;
}

/**
 * Every line with its swap display and listed swaps (spec 0111 AC-2 to AC-7).
 * Mocktail mode on puts every line under the alcohol rule, and its alcoholic
 * lines keep the 0076 picker (AC-6). Never throws.
 */
export function homeSwapRows(input: HomeSwapRowsInput): readonly HomeSwapRow[] {
  const pantryState = homeSwapPantryState(input.pantry);
  const pantryIds = new Set((input.pantry.items ?? []).map((item) => item.ingredientId));
  // A failed pantry marks nothing as owned (AC-5).
  const ownedIds = pantryState === "failed" ? null : pantryIds;
  const recipeIngredientIds = input.ingredients.map((line) => line.ingredientId);
  const excludeAlcoholic = input.alcoholFree || input.mocktail !== null;
  const baseRows: readonly { line: RecipeIngredientDetail; mocktail: MocktailLine | null }[] =
    input.mocktail
      ? input.mocktail.lines.map((line) => ({ line, mocktail: line }))
      : input.ingredients.map((line) => ({ line, mocktail: null }));

  return baseRows.map(({ line, mocktail }) => {
    const swaps = input.homeSwaps
      ? pickHomeSwaps({
          // Older cached payloads have no swaps (AC-13).
          swaps: line.swaps ?? [],
          ownedIds,
          recipeIngredientIds,
          excludeAlcoholic,
          originalAllergens: line.allergens,
        })
      : [];
    const swapDisplay = homeSwapDisplay({
      isStaple: line.isStaple,
      isVersionLine: input.isVersion || !input.homeSwaps,
      // A mocktail line that is not "unchanged" is an alcoholic line (spec 0076).
      mocktailAlcoholicLine: mocktail !== null && mocktail.kind !== "unchanged",
      displayableCount: swaps.length,
      pantryState,
      inPantry: pantryIds.has(line.ingredientId),
    });
    return { line, mocktail, swapDisplay, swaps };
  });
}

/** What one mounted recipe page has already sent (AC-11). */
export interface HomeSwapAnalyticsState {
  readonly shownSent: boolean;
  /** Line keys (`mocktailLineKey`) whose closed toggle has been opened. */
  readonly openedLineKeys: ReadonlySet<string>;
}

export const INITIAL_HOME_SWAP_ANALYTICS: HomeSwapAnalyticsState = {
  shownSent: false,
  openedLineKeys: new Set<string>(),
};

export interface HomeSwapAnalyticsStep<P> {
  /** The event to send now, or null. */
  readonly event: AnalyticsEvent<P> | null;
  readonly state: HomeSwapAnalyticsState;
}

/**
 * `home_swaps_shown` the first time at least one open block renders, then
 * never again for this state, whatever the rows become (AC-11).
 */
export function homeSwapsShownStep(
  state: HomeSwapAnalyticsState,
  input: {
    readonly rows: readonly HomeSwapRow[];
    readonly mocktailMode: boolean;
    readonly platform: string;
  },
): HomeSwapAnalyticsStep<HomeSwapsShownProperties> {
  if (state.shownSent) {
    return { event: null, state };
  }
  const event = homeSwapsShownEventFor({
    lines: input.rows.map((row) => ({ display: row.swapDisplay, picked: row.swaps })),
    mocktailMode: input.mocktailMode,
    platform: input.platform,
  });
  return event === null ? { event, state } : { event, state: { ...state, shownSent: true } };
}

/** `home_swaps_opened` once per line key, so a reopen sends nothing (AC-11). */
export function homeSwapsOpenedStep(
  state: HomeSwapAnalyticsState,
  input: {
    readonly line: Pick<RecipeIngredientDetail, "ingredientId" | "sortOrder">;
    readonly platform: string;
  },
): HomeSwapAnalyticsStep<HomeSwapsOpenedProperties> {
  const key = mocktailLineKey(input.line);
  if (state.openedLineKeys.has(key)) {
    return { event: null, state };
  }
  return {
    event: buildHomeSwapsOpenedEvent({
      ingredientId: input.line.ingredientId,
      platform: input.platform,
    }),
    state: { ...state, openedLineKeys: new Set([...state.openedLineKeys, key]) },
  };
}
